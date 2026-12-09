import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { registerLimiter, verificationResendLimiter } from '../../src/middleware/rateLimit.js'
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
  
  // Extract CSRF cookie from response and store in agent jar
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

function resetRateLimiters(ip, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase()
  registerLimiter.resetKey(`reg:${ip}`)
  verificationResendLimiter.resetKey(`verify:${normalizedEmail}`)
}

function registerFixture(model, id) {
  testRegistry.register(model, id)
}

async function createUserViaRegistration(agent, userData, ip = '127.0.0.1') {
  const csrfToken = await getCsrfToken(agent)
  resetRateLimiters(ip, userData.email)
  
  const res = await setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/register')
    .send(userData)
  
  return res
}

describe('Authentication Integration: Registration & Email Verification', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    agent = await makeAgent()
    testPrisma = getTestPrisma()
  })

  describe('Registration', () => {
    it('successful registration creates user with correct properties', async () => {
      const userData = {
        email: 'Test.User+123@Example.COM',
        password: 'ValidPassword123',
        name: 'Test User'
      }

      const res = await createUserViaRegistration(agent, userData)
      
      expect(res.status).toBe(202)
      expect(res.body).toEqual({ 
        ok: true, 
        message: 'If the email is eligible, a verification link has been sent.' 
      })

      const normalizedEmail = userData.email.trim().toLowerCase()
      const user = await testPrisma.user.findFirst({ where: { email: normalizedEmail } })
      
      expect(user).toBeTruthy()
      expect(user.email).toBe(normalizedEmail)
      expect(user.role).toBe('CUSTOMER')
      expect(user.emailVerifiedAt).toBeNull()
      expect(user.passwordHash).toBeTruthy()
      expect(user.passwordHash).toMatch(/^\$argon2id\$/)
      
      registerFixture('user', user.id)

      const tokenRecord = await testPrisma.emailVerificationToken.findFirst({ 
        where: { userId: user.id } 
      })
      expect(tokenRecord).toBeTruthy()
      expect(tokenRecord.usedAt).toBeNull()
      expect(tokenRecord.expiresAt).toBeInstanceOf(Date)
      expect(tokenRecord.expiresAt.getTime()).toBeGreaterThan(Date.now())
      expect(tokenRecord.tokenHash).toBeTruthy()
      expect(tokenRecord.tokenHash.length).toBe(64)

      const emails = getCapturedEmails()
      expect(emails.length).toBe(1)
      expect(emails[0].to).toBe(normalizedEmail)
      expect(emails[0].token).toBeTruthy()
    })

    it('duplicate registration does not reveal account existence', async () => {
      const userData = {
        email: 'duplicate@test.com',
        password: 'ValidPassword123',
        name: 'First User'
      }

      const res1 = await createUserViaRegistration(agent, userData)
      expect(res1.status).toBe(202)
      
      const user = await testPrisma.user.findFirst({ 
        where: { email: userData.email.trim().toLowerCase() } 
      })
      expect(user).toBeTruthy()
      registerFixture('user', user.id)

      const res2 = await createUserViaRegistration(agent, userData)
      expect(res2.status).toBe(202)
      expect(res2.body).toEqual(res1.body)

      const users = await testPrisma.user.findMany({ 
        where: { email: userData.email.trim().toLowerCase() } 
      })
      expect(users.length).toBe(1)
    })

    it('rejects admin role in registration payload', async () => {
      const userData = {
        email: 'admin@test.com',
        password: 'ValidPassword123',
        name: 'Admin User',
        role: 'ADMIN'
      }

      const csrfToken = await getCsrfToken(agent)
      resetRateLimiters('127.0.0.1', userData.email)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/register')
        .send(userData)

      // Zod schema strips unknown fields, so role is ignored and registration succeeds
      // Verify the created user has CUSTOMER role (not ADMIN)
      expect(res.status).toBe(202)
      expect(res.body).toEqual({ 
        ok: true, 
        message: 'If the email is eligible, a verification link has been sent.' 
      })

      const user = await testPrisma.user.findFirst({ 
        where: { email: userData.email.trim().toLowerCase() } 
      })
      expect(user).toBeTruthy()
      expect(user.role).toBe('CUSTOMER')
      registerFixture('user', user.id)
    })

    it('rejects invalid email format', async () => {
      const userData = {
        email: 'not-an-email',
        password: 'ValidPassword123'
      }

      const csrfToken = await getCsrfToken(agent)
      resetRateLimiters('127.0.0.1', userData.email)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/register')
        .send(userData)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')

      const user = await testPrisma.user.findFirst({
        where: { email: userData.email.trim().toLowerCase() }
      })
      expect(user).toBeNull()
    })

    it('rejects too-short password', async () => {
      const userData = {
        email: 'shortpass@test.com',
        password: 'short'
      }

      const csrfToken = await getCsrfToken(agent)
      resetRateLimiters('127.0.0.1', userData.email)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/register')
        .send(userData)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')

      const user = await testPrisma.user.findFirst({
        where: { email: userData.email.trim().toLowerCase() }
      })
      expect(user).toBeNull()
    })

    it('rejects missing required fields', async () => {
      const userData = {
        email: 'missing@test.com'
      }

      const csrfToken = await getCsrfToken(agent)
      resetRateLimiters('127.0.0.1', userData.email)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/register')
        .send(userData)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')

      const user = await testPrisma.user.findFirst({
        where: { email: userData.email.trim().toLowerCase() }
      })
      expect(user).toBeNull()
    })

    it('rejects missing CSRF token', async () => {
      const userData = {
        email: 'nocrsf@test.com',
        password: 'ValidPassword123'
      }

      resetRateLimiters('127.0.0.1', userData.email)
      
      const res = await agent
        .post('/api/auth/register')
        .set('Origin', ORIGIN)
        .send(userData)

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
      expect(res.body.message).toContain('CSRF token missing')

      const user = await testPrisma.user.findFirst({
        where: { email: userData.email.trim().toLowerCase() }
      })
      expect(user).toBeNull()
    })

    it('rejects invalid CSRF token', async () => {
      const userData = {
        email: 'badcsrf@test.com',
        password: 'ValidPassword123'
      }

      resetRateLimiters('127.0.0.1', userData.email)
      
      const res = await agent
        .post('/api/auth/register')
        .set('Origin', ORIGIN)
        .set(CSRF_HEADER_NAME, 'invalid-token')
        .send(userData)

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')

      const user = await testPrisma.user.findFirst({
        where: { email: userData.email.trim().toLowerCase() }
      })
      expect(user).toBeNull()
    })
  })

  describe('Email Verification', () => {
    let testUser
    let testToken

    beforeEach(async () => {
      const userData = {
        email: 'verify@test.com',
        password: 'ValidPassword123',
        name: 'Verify User'
      }

      const res = await createUserViaRegistration(agent, userData)
      expect(res.status).toBe(202)

      testUser = await testPrisma.user.findFirst({ 
        where: { email: userData.email.trim().toLowerCase() } 
      })
      registerFixture('user', testUser.id)

      const emails = getCapturedEmails()
      expect(emails.length).toBe(1)
      testToken = emails[0].token
    })

    it('valid token verifies email and consumes token', async () => {
      const res = await agent
        .get(`/api/auth/verify-email?token=${testToken}`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true, message: 'Email verified' })

      const user = await testPrisma.user.findUnique({ where: { id: testUser.id } })
      expect(user.emailVerifiedAt).toBeInstanceOf(Date)
      expect(user.emailVerifiedAt.getTime()).toBeLessThanOrEqual(Date.now())

      const tokenRecord = await testPrisma.emailVerificationToken.findFirst({ 
        where: { userId: testUser.id } 
      })
      expect(tokenRecord.usedAt).toBeInstanceOf(Date)
    })

    it('invalid token fails safely', async () => {
      const res = await agent
        .get('/api/auth/verify-email?token=invalid-token')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(res.body.message).toBe('Invalid or expired token')

      const user = await testPrisma.user.findUnique({ where: { id: testUser.id } })
      expect(user.emailVerifiedAt).toBeNull()

      const tokenRecord = await testPrisma.emailVerificationToken.findFirst({ 
        where: { userId: testUser.id } 
      })
      expect(tokenRecord.usedAt).toBeNull()
    })

    it('expired token fails safely', async () => {
      const expiredToken = 'expired-token'
      const tokenHash = hashToken(expiredToken)
      const pastDate = new Date(Date.now() - 60000)

      const tokenRecord = await testPrisma.emailVerificationToken.findFirst({
        where: { userId: testUser.id }
      })
      expect(tokenRecord).toBeTruthy()

      await testPrisma.emailVerificationToken.update({
        where: { id: tokenRecord.id },
        data: { 
          tokenHash,
          expiresAt: pastDate,
          usedAt: null
        }
      })

      const res = await agent
        .get(`/api/auth/verify-email?token=${expiredToken}`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(res.body.message).toBe('Invalid or expired token')

      const user = await testPrisma.user.findUnique({ where: { id: testUser.id } })
      expect(user.emailVerifiedAt).toBeNull()
    })

    it('reused token fails on second attempt', async () => {
      const res1 = await agent
        .get(`/api/auth/verify-email?token=${testToken}`)
        .set('Origin', ORIGIN)
      expect(res1.status).toBe(200)

      const res2 = await agent
        .get(`/api/auth/verify-email?token=${testToken}`)
        .set('Origin', ORIGIN)
      expect(res2.status).toBe(400)
      expect(res2.body.error).toBe('Bad Request')

      const user = await testPrisma.user.findUnique({ where: { id: testUser.id } })
      expect(user.emailVerifiedAt).toBeInstanceOf(Date)
    })

    it('concurrent verification allows only one success', async () => {
      const promises = Array(5).fill(null).map(() => 
        agent.get(`/api/auth/verify-email?token=${testToken}`).set('Origin', ORIGIN)
      )
      const results = await Promise.all(promises)

      const successCount = results.filter(r => r.status === 200).length
      const failCount = results.filter(r => r.status === 400).length

      expect(successCount).toBe(1)
      expect(failCount).toBe(4)

      const user = await testPrisma.user.findUnique({ where: { id: testUser.id } })
      expect(user.emailVerifiedAt).toBeInstanceOf(Date)

      const tokenRecord = await testPrisma.emailVerificationToken.findFirst({ 
        where: { userId: testUser.id } 
      })
      expect(tokenRecord.usedAt).toBeInstanceOf(Date)
    })
  })

  describe('Unverified Account Login', () => {
    it('registered but unverified customer cannot log in', async () => {
      const userData = {
        email: 'unverified@test.com',
        password: 'ValidPassword123'
      }

      const res = await createUserViaRegistration(agent, userData)
      expect(res.status).toBe(202)

      const testUser = await testPrisma.user.findFirst({ 
        where: { email: userData.email.trim().toLowerCase() } 
      })
      registerFixture('user', testUser.id)

      const loginRes = await agent
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .send(userData)

      expect(loginRes.status).toBe(401)
      expect(loginRes.body.error).toBe('Unauthorized')
      expect(loginRes.body.message).toBe('Invalid credentials')
    })
  })
})