import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { passwordResetLimiter, resetPasswordConfirmLimiter, registerLimiter } from '../../src/middleware/rateLimit.js'
import { hashToken } from '../../src/utils/crypto.js'
import { env } from '../../src/config/env.js'
import { getSharedApp } from '../helpers/shared-app.js'
import { getCapturedEmails } from '../helpers/email-capture.js'

const ORIGIN = 'http://localhost:5173'
const CSRF_COOKIE_NAME = env.CSRF_COOKIE_NAME
const CSRF_HEADER_NAME = env.CSRF_HEADER_NAME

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

function resetPasswordRateLimiters(ip, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase()
  passwordResetLimiter.resetKey(`pwreset:${ip}`)
  resetPasswordConfirmLimiter.resetKey(`pwconfirm:${normalizedEmail}`)
  registerLimiter.resetKey(`reg:${ip}`)
}

function registerFixture(model, id) {
  testRegistry.register(model, id)
}

async function createVerifiedUser(agent, userData, ip = '127.0.0.1') {
  const testPrisma = getTestPrisma()
  
  const csrfToken = await getCsrfToken(agent)
  resetPasswordRateLimiters(ip, userData.email)
  
  const res = await setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/register')
    .send(userData)
  
  if (res.status !== 202) {
    throw new Error(`Registration failed: ${res.status} ${JSON.stringify(res.body)}`)
  }
  
  const normalizedEmail = userData.email.trim().toLowerCase()
  const user = await testPrisma.user.findFirst({ where: { email: normalizedEmail } })
  if (!user) throw new Error('User not found after registration')
  
  registerFixture('user', user.id)
  
  const emails = getCapturedEmails()
  const emailRecord = emails.find(e => e.to === normalizedEmail && !e.type)
  if (!emailRecord) throw new Error('Verification email not captured')
  const rawToken = emailRecord.token
  
  const verifyRes = await agent.get(`/api/auth/verify-email?token=${rawToken}`).set('Origin', ORIGIN)
  if (verifyRes.status !== 200) {
    throw new Error(`Verification failed: ${verifyRes.status}`)
  }
  
  return { user, normalizedEmail }
}

describe('Authentication Integration: Password Reset', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    agent = await makeAgent()
    testPrisma = getTestPrisma()
  })

  describe('Forgot Password Request', () => {
    it('successful request for existing account returns generic message', async () => {
      const userData = {
        email: 'reset@test.com',
        password: 'ValidPassword123',
        name: 'Reset User'
      }
      
      const { user } = await createVerifiedUser(agent, userData)
      
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', userData.email)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({ email: userData.email })
      
      expect(res.status).toBe(202)
      expect(res.body).toEqual({
        ok: true,
        message: 'If the email is eligible, a password reset link has been sent.'
      })
      
      const emails = getCapturedEmails()
      const resetEmail = emails.find(e => e.to === userData.email.trim().toLowerCase() && e.type === 'reset')
      expect(resetEmail).toBeTruthy()
      expect(resetEmail.token).toBeTruthy()
      
      const tokenRecord = await testPrisma.passwordResetToken.findFirst({
        where: { userId: user.id }
      })
      expect(tokenRecord).toBeTruthy()
      expect(tokenRecord.usedAt).toBeNull()
      expect(tokenRecord.expiresAt).toBeInstanceOf(Date)
      expect(tokenRecord.expiresAt.getTime()).toBeGreaterThan(Date.now())
      expect(tokenRecord.tokenHash).toBeTruthy()
      expect(tokenRecord.tokenHash.length).toBe(64)
    })

    it('request for unknown account returns same generic message', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', 'unknown@test.com')
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({ email: 'unknown@test.com' })
      
      expect(res.status).toBe(202)
      expect(res.body).toEqual({
        ok: true,
        message: 'If the email is eligible, a password reset link has been sent.'
      })
      
      const emails = getCapturedEmails()
      const resetEmail = emails.find(e => e.to === 'unknown@test.com' && e.type === 'reset')
      expect(resetEmail).toBeFalsy()
      
      const user = await testPrisma.user.findFirst({
        where: { email: 'unknown@test.com' }
      })
      expect(user).toBeNull()
    })

    it('generic response prevents account enumeration', async () => {
      const userData = {
        email: 'enum@test.com',
        password: 'ValidPassword123'
      }
      
      await createVerifiedUser(agent, userData)
      
      const csrfToken = await getCsrfToken(agent)
      
      const resExisting = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({ email: userData.email })
      
      resetPasswordRateLimiters('127.0.0.1', 'notexist@test.com')
      const resNonExisting = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({ email: 'notexist@test.com' })
      
      expect(resExisting.body).toEqual(resNonExisting.body)
      expect(resExisting.status).toBe(resNonExisting.status)
    })

    it('rejects invalid email format', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', 'invalid')
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({ email: 'not-an-email' })
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('rejects missing email', async () => {
      const csrfToken = await getCsrfToken(agent)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({})
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('rejects missing CSRF token', async () => {
      const res = await agent
        .post('/api/auth/forgot-password')
        .set('Origin', ORIGIN)
        .send({ email: 'test@test.com' })
      
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
      expect(res.body.message).toContain('CSRF token missing')
    })

    it('rejects invalid CSRF token', async () => {
      const res = await agent
        .post('/api/auth/forgot-password')
        .set('Origin', ORIGIN)
        .set(CSRF_HEADER_NAME, 'invalid-token')
        .send({ email: 'test@test.com' })
      
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })
  })

  describe('Password Reset', () => {
    let testUser
    let testToken
    let normalizedEmail

    beforeEach(async () => {
      const userData = {
        email: 'resetuser@test.com',
        password: 'OldPassword123',
        name: 'Reset User'
      }
      
      const result = await createVerifiedUser(agent, userData)
      testUser = result.user
      normalizedEmail = result.normalizedEmail
      
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/forgot-password')
        .send({ email: normalizedEmail })
      
      const emails = getCapturedEmails()
      const resetEmail = emails.find(e => e.to === normalizedEmail && e.type === 'reset')
      testToken = resetEmail.token
    })

    it('valid token resets password successfully', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'NewPassword123' })
      
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true, message: 'Password has been reset' })
      
      const tokenRecord = await testPrisma.passwordResetToken.findFirst({
        where: { userId: testUser.id }
      })
      expect(tokenRecord.usedAt).toBeInstanceOf(Date)
      
      const loginCsrf = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      const loginRes = await setCsrfHeaders(agent, loginCsrf)
        .post('/api/auth/login')
        .send({ email: normalizedEmail, password: 'NewPassword123' })
      
      expect(loginRes.status).toBe(200)
      expect(loginRes.body.ok).toBe(true)
    })

    it('old password no longer works after reset', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'NewPassword123' })
      
      const loginCsrf = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      const loginRes = await setCsrfHeaders(agent, loginCsrf)
        .post('/api/auth/login')
        .send({ email: normalizedEmail, password: 'OldPassword123' })
      
      expect(loginRes.status).toBe(401)
      expect(loginRes.body.error).toBe('Unauthorized')
      expect(loginRes.body.message).toBe('Invalid credentials')
    })

    it('new password works after reset', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'NewPassword123' })
      
      const loginCsrf = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      const loginRes = await setCsrfHeaders(agent, loginCsrf)
        .post('/api/auth/login')
        .send({ email: normalizedEmail, password: 'NewPassword123' })
      
      expect(loginRes.status).toBe(200)
      expect(loginRes.body.ok).toBe(true)
      expect(loginRes.body.user).toHaveProperty('id')
    })

    it('invalid token is rejected', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: 'invalid-token', password: 'NewPassword123' })
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(res.body.message).toBe('Invalid or expired token')
      
      const tokenRecord = await testPrisma.passwordResetToken.findFirst({
        where: { userId: testUser.id }
      })
      expect(tokenRecord.usedAt).toBeNull()
    })

    it('expired token is rejected', async () => {
      const expiredToken = 'expired-token'
      const tokenHash = hashToken(expiredToken)
      const pastDate = new Date(Date.now() - 60000)
      
      const tokenRecord = await testPrisma.passwordResetToken.findFirst({
        where: { userId: testUser.id }
      })
      expect(tokenRecord).toBeTruthy()
      
      await testPrisma.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: { 
          tokenHash,
          expiresAt: pastDate,
          usedAt: null
        }
      })
      
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: expiredToken, password: 'NewPassword123' })
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(res.body.message).toBe('Invalid or expired token')
      
      const user = await testPrisma.user.findUnique({ where: { id: testUser.id } })
      const loginCsrf = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      const loginRes = await setCsrfHeaders(agent, loginCsrf)
        .post('/api/auth/login')
        .send({ email: normalizedEmail, password: 'OldPassword123' })
      expect(loginRes.status).toBe(200)
    })

    it('already-used token is rejected on second attempt', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res1 = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'NewPassword123' })
      expect(res1.status).toBe(200)
      
      const res2 = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'AnotherPassword123' })
      expect(res2.status).toBe(400)
      expect(res2.body.error).toBe('Bad Request')
      expect(res2.body.message).toBe('Invalid or expired token')
    })

    it('token is stored securely (hashed) and cannot be reused', async () => {
      const tokenRecord = await testPrisma.passwordResetToken.findFirst({
        where: { userId: testUser.id }
      })
      expect(tokenRecord.tokenHash).toBeTruthy()
      expect(tokenRecord.tokenHash.length).toBe(64)
      expect(tokenRecord.tokenHash).not.toBe(testToken)
      expect(tokenRecord.tokenHash).toMatch(/^[a-f0-9]{64}$/i)
      
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'NewPassword123' })
      
      const tokenRecordAfter = await testPrisma.passwordResetToken.findUnique({
        where: { id: tokenRecord.id }
      })
      expect(tokenRecordAfter.usedAt).toBeInstanceOf(Date)
    })

    it('session invalidation occurs after password reset', async () => {
      const loginCsrf = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      const loginRes = await setCsrfHeaders(agent, loginCsrf)
        .post('/api/auth/login')
        .send({ email: normalizedEmail, password: 'OldPassword123' })
      expect(loginRes.status).toBe(200)
      
      const sessionCookie = loginRes.headers['set-cookie']?.find(c => c.startsWith('session_token='))
      expect(sessionCookie).toBeTruthy()
      
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'NewPassword123' })
      
      const sessions = await testPrisma.session.findMany({
        where: { userId: testUser.id, revokedAt: null }
      })
      expect(sessions.length).toBe(0)
      
      const allSessions = await testPrisma.session.findMany({
        where: { userId: testUser.id }
      })
      for (const session of allSessions) {
        expect(session.revokedAt).toBeInstanceOf(Date)
      }
    })

    it('rejects invalid token format', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: '', password: 'NewPassword123' })
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(res.body.message).toBe('Invalid input')
    })

    it('rejects too-short password', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken, password: 'short' })
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('rejects missing password', async () => {
      const csrfToken = await getCsrfToken(agent)
      resetPasswordRateLimiters('127.0.0.1', normalizedEmail)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/reset-password')
        .send({ token: testToken })
      
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('rejects missing CSRF token on reset', async () => {
      // Use a fresh agent without CSRF cookie to test missing token
      const freshAgent = await makeAgent()
      const res = await freshAgent
        .post('/api/auth/reset-password')
        .set('Origin', ORIGIN)
        .send({ token: testToken, password: 'NewPassword123' })
      
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
      expect(res.body.message).toContain('CSRF token missing')
    })

    it('rejects invalid CSRF token on reset', async () => {
      const res = await agent
        .post('/api/auth/reset-password')
        .set('Origin', ORIGIN)
        .set(CSRF_HEADER_NAME, 'invalid-token')
        .send({ token: testToken, password: 'NewPassword123' })
      
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })
  })
})