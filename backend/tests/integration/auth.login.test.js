import { describe, it, expect, beforeEach } from 'vitest'
import crypto from 'crypto'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { hashToken } from '../../src/utils/crypto.js'
import { env } from '../../src/config/env.js'
import { addCapturedEmail, getCapturedEmails } from '../helpers/email-capture.js'
import { getSharedApp, createTestApp } from '../helpers/shared-app.js'
import {
  makeAgent,
  getCsrfToken,
  setCsrfHeaders,
  resetLoginLimiter,
  resetRegisterLimiter,
  registerFixture,
  createVerifiedCustomer,
  createAdminFixture,
  getCookieSettings,
  parseCookieHeader,
  extractCookieAttributes,
  createTestAdminRouter,
} from '../helpers/auth-test-helpers.js'

const ORIGIN = 'http://localhost:5173'
const COOKIE_NAME = env.COOKIE_NAME
const CSRF_COOKIE_NAME = env.CSRF_COOKIE_NAME
const CSRF_HEADER_NAME = env.CSRF_HEADER_NAME

let testAdminRouter = null
let testAppWithAdminRoutes = null

async function mountTestRoutes() {
  if (!testAdminRouter) {
    testAdminRouter = await createTestAdminRouter()
    testAppWithAdminRoutes = await createTestApp(testAdminRouter)
  }
}

async function makeAdminAgent() {
  return request.agent(testAppWithAdminRoutes)
}

async function makeAgentWithTestRoutes() {
  return request.agent(testAppWithAdminRoutes)
}

describe('Authentication Integration: Login, Logout, Session & Authorization', () => {
  let agent
  let testPrisma
  let adminFixture

  beforeEach(async () => {
    await mountTestRoutes()
    agent = await makeAgent()
    testPrisma = getTestPrisma()
    adminFixture = await createAdminFixture()
  })

  describe('Login', () => {
    let customerUser

    beforeEach(async () => {
      const result = await createVerifiedCustomer(agent, {
        email: `login-customer-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'Login Customer'
      })
      customerUser = result.user
    })

    it('valid verified CUSTOMER login returns session and CSRF token', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(agent)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/login')
        .send({ email: customerUser.email, password: 'ValidPassword123' })
      
      expect(res.status).toBe(200)
      expect(res.body).toHaveProperty('ok', true)
      expect(res.body).toHaveProperty('user')
      expect(res.body).toHaveProperty('csrfToken')
      expect(res.body.user.email).toBe(customerUser.email)
      expect(res.body.user.role).toBe('CUSTOMER')
      expect(res.body.user).not.toHaveProperty('passwordHash')
      
      const sessionCookie = extractCookieAttributes(res.headers['set-cookie'], COOKIE_NAME)
      expect(sessionCookie).toBeTruthy()
      
      const csrfCookie = extractCookieAttributes(res.headers['set-cookie'], CSRF_COOKIE_NAME)
      expect(csrfCookie).toBeTruthy()
    })

    it('valid ADMIN login works', async () => {
      const adminAgent = await makeAgent()
      resetLoginLimiter('127.0.0.1', adminFixture.email)
      const csrfToken = await getCsrfToken(adminAgent)
      
      const res = await setCsrfHeaders(adminAgent, csrfToken)
        .post('/api/auth/login')
        .send({ email: adminFixture.email, password: 'AdminPass123' })
      
      expect(res.status).toBe(200)
      expect(res.body).toHaveProperty('ok', true)
      expect(res.body.user.role).toBe('ADMIN')
      expect(res.body).toHaveProperty('csrfToken')
    })

    it('incorrect password returns generic error', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(agent)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/login')
        .send({ email: customerUser.email, password: 'WrongPassword123' })
      
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'Unauthorized', message: 'Invalid credentials' })
    })

    it('unknown email returns generic error', async () => {
      resetLoginLimiter('127.0.0.1', 'unknown@test.com')
      const csrfToken = await getCsrfToken(agent)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/login')
        .send({ email: 'unknown@test.com', password: 'ValidPassword123' })
      
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'Unauthorized', message: 'Invalid credentials' })
    })

    it('unverified account cannot log in', async () => {
      const unverifiedAgent = await makeAgent()
      const unverifiedEmail = `unverified-${Date.now()}@test.com`
      
      const csrfToken = await getCsrfToken(unverifiedAgent)
      resetRegisterLimiter('127.0.0.1')
      
      await setCsrfHeaders(unverifiedAgent, csrfToken)
        .post('/api/auth/register')
        .send({ email: unverifiedEmail, password: 'ValidPassword123' })
      
      resetLoginLimiter('127.0.0.1', unverifiedEmail)
      const loginCsrf = await getCsrfToken(unverifiedAgent)
      
      const res = await setCsrfHeaders(unverifiedAgent, loginCsrf)
        .post('/api/auth/login')
        .send({ email: unverifiedEmail, password: 'ValidPassword123' })
      
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: 'Unauthorized', message: 'Invalid credentials' })
    })

    it('email normalization works for login', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email.toUpperCase())
      const csrfToken = await getCsrfToken(agent)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/login')
        .send({ email: customerUser.email.toUpperCase(), password: 'ValidPassword123' })
      
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
    })

    it('all credential errors return identical response', async () => {
      const testCases = [
        { email: customerUser.email, password: 'WrongPassword123' },
        { email: 'nonexistent@test.com', password: 'ValidPassword123' },
        { email: customerUser.email.toUpperCase(), password: 'WrongPassword123' },
      ]
      
      for (const tc of testCases) {
        resetLoginLimiter('127.0.0.1', tc.email)
        const csrfToken = await getCsrfToken(agent)
        
        const res = await setCsrfHeaders(agent, csrfToken)
          .post('/api/auth/login')
          .send(tc)
        
        expect(res.status).toBe(401)
        expect(res.body).toEqual({ error: 'Unauthorized', message: 'Invalid credentials' })
      }
    })

    it('successful login creates session in database', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(agent)
      
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/auth/login')
        .send({ email: customerUser.email, password: 'ValidPassword123' })
      
      expect(res.status).toBe(200)
      
      const sessionCookie = extractCookieAttributes(res.headers['set-cookie'], COOKIE_NAME)
      const sessionToken = parseCookieHeader(sessionCookie)[COOKIE_NAME]
      const tokenHash = hashToken(sessionToken)
      
      const session = await testPrisma.session.findUnique({ where: { tokenHash } })
      expect(session).toBeTruthy()
      expect(session.userId).toBe(customerUser.id)
      expect(session.revokedAt).toBeNull()
      expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now())
    })
  })

  describe('Session and Cookies', () => {
    let customerUser
    let loggedInAgent
    let loginRes

    beforeEach(async () => {
      const result = await createVerifiedCustomer(agent, {
        email: `session-customer-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'Session Customer'
      })
      customerUser = result.user
      loggedInAgent = result.agent
      loginRes = result.loginRes
    })

    it('session token is opaque and stored hashed', async () => {
      const sessionCookie = extractCookieAttributes(loginRes.headers['set-cookie'], COOKIE_NAME)
      
      const sessionToken = parseCookieHeader(sessionCookie)[COOKIE_NAME]
      expect(sessionToken).toBeTruthy()
      expect(sessionToken.length).toBe(64) // 32 bytes hex
      
      const tokenHash = hashToken(sessionToken)
      const session = await testPrisma.session.findUnique({ where: { tokenHash } })
      expect(session).toBeTruthy()
      expect(session.tokenHash).toBe(tokenHash)
    })

    it('session cookie has correct attributes', async () => {
      const cookieSettings = getCookieSettings()
      const sessionCookie = extractCookieAttributes(loginRes.headers['set-cookie'], COOKIE_NAME)
      
      expect(sessionCookie).toContain('HttpOnly')
      expect(sessionCookie).toContain('Path=/')
      expect(sessionCookie).toMatch(new RegExp(`SameSite=${cookieSettings.sameSite}`, 'i'))
      if (cookieSettings.secure) {
        expect(sessionCookie).toContain('Secure')
      }
      expect(sessionCookie).toMatch(/Max-Age=\d+/)
    })

    it('CSRF cookie has correct attributes', async () => {
      const cookieSettings = getCookieSettings()
      const csrfCookie = extractCookieAttributes(loginRes.headers['set-cookie'], CSRF_COOKIE_NAME)
      
      expect(csrfCookie).toContain('Path=/')
      expect(csrfCookie).toMatch(new RegExp(`SameSite=${cookieSettings.sameSite}`, 'i'))
      if (cookieSettings.secure) {
        expect(csrfCookie).toContain('Secure')
      }
      // CSRF cookie is NOT HttpOnly (accessible to JS for header)
      expect(csrfCookie).not.toContain('HttpOnly')
    })

    it('expired session is rejected', async () => {
      const expiredToken = crypto.randomBytes(32).toString('hex')
      const tokenHash = hashToken(expiredToken)
      const pastDate = new Date(Date.now() - 60000)
      
      await testPrisma.session.create({
        data: {
          userId: customerUser.id,
          tokenHash,
          expiresAt: pastDate,
        }
      })
      registerFixture('session', (await testPrisma.session.findUnique({ where: { tokenHash } })).id)
      
      const expiredAgent = await makeAgent()
      expiredAgent.jar.setCookie(`${COOKIE_NAME}=${expiredToken}`, ORIGIN)
      
      const res = await expiredAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
    })

    it('revoked session is rejected', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(loggedInAgent)
      const logoutRes = await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      expect(logoutRes.status).toBe(200)
      
      const res = await loggedInAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
    })

    it('deleted user session is rejected', async () => {
      const tokenHash = hashToken(crypto.randomBytes(32).toString('hex'))
      await testPrisma.session.create({
        data: {
          userId: customerUser.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 3600000),
        }
      })
      const session = await testPrisma.session.findUnique({ where: { tokenHash } })
      registerFixture('session', session.id)
      
      await testPrisma.user.delete({ where: { id: customerUser.id } })
      
      const deletedAgent = await makeAgent()
      deletedAgent.jar.setCookie(`${COOKIE_NAME}=${session.tokenHash}`, ORIGIN)
      
      const res = await deletedAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
    })
  })

  describe('Current User Endpoint', () => {
    let customerUser
    let loggedInAgent

    beforeEach(async () => {
      const result = await createVerifiedCustomer(agent, {
        email: `me-customer-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'Me Customer'
      })
      customerUser = result.user
      loggedInAgent = result.agent
    })

    it('authenticated user can access GET /api/auth/me', async () => {
      const res = await loggedInAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body).toHaveProperty('ok', true)
      expect(res.body).toHaveProperty('user')
    })

    it('unauthenticated request receives 401', async () => {
      const freshAgent = await makeAgent()
      const res = await freshAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })

    it('response contains only safe user fields', async () => {
      const res = await loggedInAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      
      const user = res.body.user
      expect(user).toHaveProperty('id')
      expect(user).toHaveProperty('email')
      expect(user).toHaveProperty('name')
      expect(user).toHaveProperty('role')
      expect(user).toHaveProperty('emailVerifiedAt')
      expect(user).toHaveProperty('createdAt')
      expect(user).not.toHaveProperty('passwordHash')
      expect(user).not.toHaveProperty('sessions')
      expect(user).not.toHaveProperty('verificationTokens')
    })

    it('ADMIN user shows correct role', async () => {
      const adminAgent = await makeAgent()
      resetLoginLimiter('127.0.0.1', adminFixture.email)
      const csrfToken = await getCsrfToken(adminAgent)
      
      await setCsrfHeaders(adminAgent, csrfToken)
        .post('/api/auth/login')
        .send({ email: adminFixture.email, password: 'AdminPass123' })
      
      const res = await adminAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.user.role).toBe('ADMIN')
    })
  })

  describe('Logout', () => {
    let customerUser
    let loggedInAgent

    beforeEach(async () => {
      const result = await createVerifiedCustomer(agent, {
        email: `logout-customer-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'Logout Customer'
      })
      customerUser = result.user
      loggedInAgent = result.agent
    })

    it('revokes the current session', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(loggedInAgent)
      const res = await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true, message: 'Logged out' })
      
      const session = await testPrisma.session.findFirst({
        where: { userId: customerUser.id, revokedAt: null }
      })
      expect(session).toBeNull()
    })

    it('clears session and CSRF cookies', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(loggedInAgent)
      const res = await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      
      const cookies = res.headers['set-cookie'] || []
      const isCleared = (cookie) => cookie.includes('Max-Age=0') || cookie.includes('Expires=Thu, 01 Jan 1970')
      const sessionCleared = cookies.some(c => c.startsWith(`${COOKIE_NAME}=`) && isCleared(c))
      const csrfCleared = cookies.some(c => c.startsWith(`${CSRF_COOKIE_NAME}=`) && isCleared(c))
      
      expect(sessionCleared).toBe(true)
      expect(csrfCleared).toBe(true)
    })

    it('reusing old session after logout returns 401', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(loggedInAgent)
      await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      
      const res = await loggedInAgent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
    })

    it('logout does not revoke unrelated users sessions', async () => {
      // Create second user
      const agent2 = await makeAgent()
      const result2 = await createVerifiedCustomer(agent2, {
        email: `logout-other-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'Other User'
      })
      
      // Logout first user
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken1 = await getCsrfToken(loggedInAgent)
      await setCsrfHeaders(loggedInAgent, csrfToken1).post('/api/auth/logout')
      
      // Second user should still be authenticated
      const res = await result2.agent.get('/api/auth/me').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
    })
  })

  describe('CSRF', () => {
    let customerUser
    let loggedInAgent

    beforeEach(async () => {
      const result = await createVerifiedCustomer(agent, {
        email: `csrf-customer-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'CSRF Customer'
      })
      customerUser = result.user
      loggedInAgent = result.agent
    })

    it('missing CSRF token on POST is rejected', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      // Use a fresh agent without default CSRF header
      const freshAgent = await makeAgent()
      // Copy session cookie from loggedInAgent to freshAgent
      const sessionCookie = loggedInAgent.jar.getCookie(ORIGIN, COOKIE_NAME)
      if (sessionCookie) {
        freshAgent.jar.setCookie(`${COOKIE_NAME}=${sessionCookie}`, ORIGIN)
      }
      const res = await freshAgent
        .post('/api/auth/logout')
        .set('Origin', ORIGIN)
      
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
      expect(res.body.message).toContain('CSRF token missing')
    })

    it('invalid CSRF token on POST is rejected', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const res = await loggedInAgent
        .post('/api/auth/logout')
        .set('Origin', ORIGIN)
        .set(CSRF_HEADER_NAME, 'invalid-token')
      
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('valid session-bound CSRF token accepted on protected POST', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(loggedInAgent)
      const res = await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      
      expect(res.status).toBe(200)
    })

    it('login rotates pre-auth CSRF to session-bound CSRF', async () => {
      const freshAgent = await makeAgent()
      const preAuthCsrf = await getCsrfToken(freshAgent)
      expect(preAuthCsrf).toMatch(/^preauth:/)
      
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const loginRes = await setCsrfHeaders(freshAgent, preAuthCsrf)
        .post('/api/auth/login')
        .send({ email: customerUser.email, password: 'ValidPassword123' })
      
      expect(loginRes.status).toBe(200)
      expect(loginRes.body.csrfToken).toMatch(/^session:/)
      
      const csrfCookie = extractCookieAttributes(loginRes.headers['set-cookie'], CSRF_COOKIE_NAME)
      expect(csrfCookie).toBeTruthy()
      expect(csrfCookie).toContain('session%3A')
    })

    it('logout invalidates the authenticated CSRF token', async () => {
      resetLoginLimiter('127.0.0.1', customerUser.email)
      const csrfToken = await getCsrfToken(loggedInAgent)
      
      await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      
      const res = await setCsrfHeaders(loggedInAgent, csrfToken).post('/api/auth/logout')
      expect(res.status).toBe(403)
    })
  })

  describe('Authorization', () => {
    let customerUser
    let loggedInAgent

    beforeEach(async () => {
      const agentWithTestRoutes = await makeAgentWithTestRoutes()
      const result = await createVerifiedCustomer(agentWithTestRoutes, {
        email: `authz-customer-${Date.now()}@test.com`,
        password: 'ValidPassword123',
        name: 'AuthZ Customer'
      })
      customerUser = result.user
      loggedInAgent = result.agent
    })

    it('CUSTOMER cannot access ADMIN-only route', async () => {
      const res = await loggedInAgent.get('/api/test/admin-only').set('Origin', ORIGIN)
      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
      expect(res.body.message).toBe('Insufficient permissions')
    })

    it('ADMIN can access ADMIN-only route', async () => {
      const adminAgent = await makeAdminAgent()
      resetLoginLimiter('127.0.0.1', adminFixture.email)
      const csrfToken = await getCsrfToken(adminAgent)
      
      await setCsrfHeaders(adminAgent, csrfToken)
        .post('/api/auth/login')
        .send({ email: adminFixture.email, password: 'AdminPass123' })
      
      const res = await adminAgent.get('/api/test/admin-only').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true, message: 'Admin access granted' })
    })

    it('unauthenticated requests return 401 before role check', async () => {
      const freshAgent = await makeAdminAgent()
      const res = await freshAgent.get('/api/test/admin-only').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })

    it('role checks use server-side authenticated user data', async () => {
      // CUSTOMER tries to access CUSTOMER-only route (should work)
      const res1 = await loggedInAgent.get('/api/test/customer-only').set('Origin', ORIGIN)
      expect(res1.status).toBe(200)
      
      // ADMIN tries to access CUSTOMER-only route (should be denied - explicit role checking)
      const adminAgent = await makeAdminAgent()
      resetLoginLimiter('127.0.0.1', adminFixture.email)
      const csrfToken = await getCsrfToken(adminAgent)
      
      await setCsrfHeaders(adminAgent, csrfToken)
        .post('/api/auth/login')
        .send({ email: adminFixture.email, password: 'AdminPass123' })
      
      const res2 = await adminAgent.get('/api/test/customer-only').set('Origin', ORIGIN)
      expect(res2.status).toBe(403)
      expect(res2.body.error).toBe('Forbidden')
    })
  })
})