import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { verificationResendLimiter } from '../../src/middleware/rateLimit.js'
import { hashToken } from '../../src/utils/crypto.js'
import { env } from '../../src/config/env.js'
import { getSharedApp } from '../helpers/shared-app.js'
import { getCapturedEmails, clearCapturedEmails } from '../helpers/email-capture.js'

const ORIGIN = 'http://localhost:5173'
const CSRF_COOKIE_NAME = env.CSRF_COOKIE_NAME
const CSRF_HEADER_NAME = env.CSRF_HEADER_NAME
const GENERIC_RESPONSE = {
  ok: true,
  message: 'If eligible, a verification link has been sent.',
}

async function makeAgent() {
  const app = await getSharedApp()
  return request.agent(app)
}

async function getCsrfToken(agent) {
  const res = await agent.get('/api/auth/csrf-token').set('Origin', ORIGIN)
  expect(res.status).toBe(200)
  expect(res.body).toHaveProperty('csrfToken')

  const cookies = res.headers['set-cookie'] || []
  for (const cookie of cookies) {
    if (cookie.startsWith(`${CSRF_COOKIE_NAME}=`)) {
      agent.jar.setCookie(cookie, ORIGIN)
      break
    }
  }

  return res.body.csrfToken
}

function setCsrfHeaders(agent, csrfToken) {
  return agent.set(CSRF_HEADER_NAME, csrfToken).set('Origin', ORIGIN)
}

function resetResendLimiter(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase()
  verificationResendLimiter.resetKey(`verify:${normalizedEmail}`)
}

function registerFixture(model, id) {
  testRegistry.register(model, id)
}

async function postResendVerification(agent, email) {
  const csrfToken = await getCsrfToken(agent)
  resetResendLimiter(email)
  return setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/resend-verification')
    .send({ email })
}

async function registerUser(agent, userData) {
  const csrfToken = await getCsrfToken(agent)
  const res = await setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/register')
    .send(userData)
  expect(res.status).toBe(202)

  const normalizedEmail = userData.email.trim().toLowerCase()
  const user = await getTestPrisma().user.findFirst({ where: { email: normalizedEmail } })
  expect(user).toBeTruthy()
  registerFixture('user', user.id)
  return user
}

describe('Authentication Integration: Resend Verification', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    agent = await makeAgent()
    testPrisma = getTestPrisma()
  })

  it('existing unverified customer receives a new verification token and email', async () => {
    const userData = {
      email: 'resend-unverified@test.com',
      password: 'ValidPassword123',
      name: 'Resend User',
    }
    const user = await registerUser(agent, userData)

    const registrationEmails = getCapturedEmails()
    expect(registrationEmails.length).toBe(1)
    const originalToken = registrationEmails[0].token

    clearCapturedEmails()

    const res = await postResendVerification(agent, userData.email)
    expect(res.status).toBe(202)
    expect(res.body).toEqual(GENERIC_RESPONSE)

    // A verification email was requested for the unverified customer.
    const emails = getCapturedEmails()
    expect(emails.length).toBe(1)
    expect(emails[0].to).toBe(userData.email)
    expect(emails[0].token).toBeTruthy()
    expect(emails[0].token).not.toBe(originalToken)

    // Only the hashed new token is stored, under the existing 24h expiry policy.
    const newTokenRecord = await testPrisma.emailVerificationToken.findFirst({
      where: { userId: user.id, tokenHash: hashToken(emails[0].token) },
    })
    expect(newTokenRecord).toBeTruthy()
    expect(newTokenRecord.tokenHash).not.toBe(emails[0].token)
    expect(newTokenRecord.usedAt).toBeNull()
    expect(newTokenRecord.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000)
    expect(newTokenRecord.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000 + 5000)

    // The previous token was invalidated by the resend.
    const originalTokenRecord = await testPrisma.emailVerificationToken.findFirst({
      where: { userId: user.id, tokenHash: hashToken(originalToken) },
    })
    expect(originalTokenRecord).toBeTruthy()
    expect(originalTokenRecord.usedAt).toBeInstanceOf(Date)

    // The new token verifies the account.
    const verifyRes = await agent
      .get(`/api/auth/verify-email?token=${emails[0].token}`)
      .set('Origin', ORIGIN)
    expect(verifyRes.status).toBe(200)

    const verifiedUser = await testPrisma.user.findUnique({ where: { id: user.id } })
    expect(verifiedUser.emailVerifiedAt).toBeInstanceOf(Date)
  })

  it('previous verification token cannot be reused after a resend', async () => {
    const userData = {
      email: 'resend-previous-token@test.com',
      password: 'ValidPassword123',
    }
    const user = await registerUser(agent, userData)
    const originalToken = getCapturedEmails()[0].token

    clearCapturedEmails()
    const res = await postResendVerification(agent, userData.email)
    expect(res.status).toBe(202)
    const newToken = getCapturedEmails()[0].token
    expect(newToken).toBeTruthy()
    expect(newToken).not.toBe(originalToken)

    const oldVerifyRes = await agent
      .get(`/api/auth/verify-email?token=${originalToken}`)
      .set('Origin', ORIGIN)
    expect(oldVerifyRes.status).toBe(400)
    expect(oldVerifyRes.body.message).toBe('Invalid or expired token')

    const stillUnverified = await testPrisma.user.findUnique({ where: { id: user.id } })
    expect(stillUnverified.emailVerifiedAt).toBeNull()

    const newVerifyRes = await agent
      .get(`/api/auth/verify-email?token=${newToken}`)
      .set('Origin', ORIGIN)
    expect(newVerifyRes.status).toBe(200)
  })

  it('expired resent verification token cannot be reused', async () => {
    const userData = {
      email: 'resend-expired-token@test.com',
      password: 'ValidPassword123',
    }
    const user = await registerUser(agent, userData)

    clearCapturedEmails()
    const res = await postResendVerification(agent, userData.email)
    expect(res.status).toBe(202)
    const newToken = getCapturedEmails()[0].token
    expect(newToken).toBeTruthy()

    const tokenRecord = await testPrisma.emailVerificationToken.findFirst({
      where: { userId: user.id, tokenHash: hashToken(newToken) },
    })
    expect(tokenRecord).toBeTruthy()

    await testPrisma.emailVerificationToken.update({
      where: { id: tokenRecord.id },
      data: { expiresAt: new Date(Date.now() - 60000) },
    })

    const verifyRes = await agent
      .get(`/api/auth/verify-email?token=${newToken}`)
      .set('Origin', ORIGIN)
    expect(verifyRes.status).toBe(400)
    expect(verifyRes.body.message).toBe('Invalid or expired token')

    const stillUnverified = await testPrisma.user.findUnique({ where: { id: user.id } })
    expect(stillUnverified.emailVerifiedAt).toBeNull()
  })

  it('already verified customer does not receive another verification email', async () => {
    const userData = {
      email: 'resend-verified@test.com',
      password: 'ValidPassword123',
    }
    const user = await registerUser(agent, userData)
    const originalToken = getCapturedEmails()[0].token

    const verifyRes = await agent
      .get(`/api/auth/verify-email?token=${originalToken}`)
      .set('Origin', ORIGIN)
    expect(verifyRes.status).toBe(200)

    const tokensBefore = await testPrisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    })

    clearCapturedEmails()

    const res = await postResendVerification(agent, userData.email)
    expect(res.status).toBe(202)
    expect(res.body).toEqual(GENERIC_RESPONSE)

    expect(getCapturedEmails().length).toBe(0)

    const tokensAfter = await testPrisma.emailVerificationToken.findMany({
      where: { userId: user.id },
    })
    expect(tokensAfter.length).toBe(tokensBefore.length)
  })

  it('unknown email does not reveal account existence', async () => {
    const res = await postResendVerification(agent, 'no-such-user@test.com')

    expect(res.status).toBe(202)
    expect(res.body).toEqual(GENERIC_RESPONSE)
    expect(getCapturedEmails().length).toBe(0)

    const user = await testPrisma.user.findFirst({
      where: { email: 'no-such-user@test.com' },
    })
    expect(user).toBeNull()
  })
})
