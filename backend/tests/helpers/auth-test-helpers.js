import request from 'supertest'
import { testRegistry } from './test-registry.js'
import { getTestPrisma } from './test-prisma.js'
import { loginLimiter, registerLimiter } from '../../src/middleware/rateLimit.js'
import { hashPassword } from '../../src/utils/password.js'
import { env } from '../../src/config/env.js'
import { addCapturedEmail, getCapturedEmails, clearCapturedEmails } from './email-capture.js'
import { getSharedApp } from './shared-app.js'

const ORIGIN = 'http://localhost:5173'
const CSRF_COOKIE_NAME = env.CSRF_COOKIE_NAME
const CSRF_HEADER_NAME = env.CSRF_HEADER_NAME

export async function makeAgent() {
  const app = await getSharedApp()
  return request.agent(app)
}

export async function getCsrfToken(agent) {
  const res = await agent.get('/api/auth/csrf-token').set('Origin', ORIGIN)
  if (res.status !== 200) {
    throw new Error(`Failed to get CSRF token: ${res.status} ${res.body?.message || ''}`)
  }
  if (!res.body?.csrfToken) {
    throw new Error('CSRF token not in response body')
  }
  
  const cookies = res.headers['set-cookie'] || []
  for (const cookie of cookies) {
    if (cookie.startsWith(`${CSRF_COOKIE_NAME}=`)) {
      agent.jar.setCookie(cookie, ORIGIN)
      break
    }
  }
  
  return res.body.csrfToken
}

export function setCsrfHeaders(agent, csrfToken) {
  return agent.set(CSRF_HEADER_NAME, csrfToken).set('Origin', ORIGIN)
}

export function resetLoginLimiter(ip, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase()
  loginLimiter.resetKey(`login:${ip}:${normalizedEmail}`)
}

export function resetRegisterLimiter(ip) {
  registerLimiter.resetKey(`reg:${ip}`)
}

export function registerFixture(model, id) {
  testRegistry.register(model, id)
}

export async function createVerifiedCustomer(agent, userData, ip = '127.0.0.1') {
  const testPrisma = getTestPrisma()
  const overallStart = Date.now()
  
  const csrfStart = Date.now()
  const csrfToken = await getCsrfToken(agent)
  console.log(`[TIMING] getCsrfToken: ${Date.now() - csrfStart}ms`)
  
  resetRegisterLimiter(ip)
  
  const regStart = Date.now()
  const res = await setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/register')
    .send(userData)
  console.log(`[TIMING] register request: ${Date.now() - regStart}ms`)
  
  if (res.status !== 202) {
    throw new Error(`Registration failed: ${res.status} ${JSON.stringify(res.body)}`)
  }
  
  const normalizedEmail = userData.email.trim().toLowerCase()
  const user = await testPrisma.user.findFirst({ where: { email: normalizedEmail } })
  if (!user) throw new Error('User not found after registration')
  
  registerFixture('user', user.id)
  
  // Get the raw token from captured emails (shared module)
  const captured = getCapturedEmails()
  const emailRecord = captured.find(e => e.to === normalizedEmail && !e.type)
  if (!emailRecord) throw new Error('Verification email not captured')
  const rawToken = emailRecord.token
  
  const verifyStart = Date.now()
  const verifyRes = await agent.get(`/api/auth/verify-email?token=${rawToken}`).set('Origin', ORIGIN)
  console.log(`[TIMING] verify email: ${Date.now() - verifyStart}ms`)
  if (verifyRes.status !== 200) {
    throw new Error(`Verification failed: ${verifyRes.status}`)
  }
  
  // Log in the user
  resetLoginLimiter(ip, normalizedEmail)
  const loginCsrfStart = Date.now()
  const loginCsrf = await getCsrfToken(agent)
  console.log(`[TIMING] getCsrfToken (login): ${Date.now() - loginCsrfStart}ms`)
  
  const loginStart = Date.now()
  const loginRes = await setCsrfHeaders(agent, loginCsrf)
    .post('/api/auth/login')
    .send({ email: normalizedEmail, password: userData.password })
  console.log(`[TIMING] login request: ${Date.now() - loginStart}ms`)
  
  if (loginRes.status !== 200) {
    throw new Error(`Login failed after verification: ${loginRes.status} ${JSON.stringify(loginRes.body)}`)
  }
  
  console.log(`[TIMING] createVerifiedCustomer total: ${Date.now() - overallStart}ms`)
  return { user, agent, loginRes }
}

export async function createAdminFixture() {
  const testPrisma = getTestPrisma()
  const overallStart = Date.now()
  
  const email = `admin-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`
  const hashStart = Date.now()
  const passwordHash = await hashPassword('AdminPass123')
  console.log(`[TIMING] hashPassword: ${Date.now() - hashStart}ms`)
  
  const createStart = Date.now()
  const adminUser = await testPrisma.user.create({
    data: {
      email,
      passwordHash,
      role: 'ADMIN',
      emailVerifiedAt: new Date(),
    }
  })
  console.log(`[TIMING] prisma user.create (admin): ${Date.now() - createStart}ms`)
  
  testRegistry.registerAdmin(adminUser.id)
  console.log(`[TIMING] createAdminFixture total: ${Date.now() - overallStart}ms`)
  return { ...adminUser, password: 'AdminPass123' }
}

export function getCookieSettings() {
  return {
    cookieName: env.COOKIE_NAME,
    csrfCookieName: env.CSRF_COOKIE_NAME,
    sameSite: env.COOKIE_SAMESITE,
    secure: env.COOKIE_SECURE,
    sessionTtlHours: env.SESSION_TTL_HOURS,
  }
}

export function parseCookieHeader(cookieHeader) {
  if (!cookieHeader) return {}
  const cookies = {}
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name && rest.length) {
      cookies[name] = rest.join('=')
    }
  }
  return cookies
}

export function extractCookieAttributes(setCookieHeader, cookieName) {
  if (!setCookieHeader) return null
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader]
  for (const cookie of cookies) {
    if (cookie.startsWith(`${cookieName}=`)) {
      return cookie
    }
  }
  return null
}

export async function createTestAdminRouter() {
  const { Router } = await import('express')
  const { authenticateSession } = await import('../../src/middleware/auth.js')
  const { requireRole } = await import('../../src/middleware/auth.js')
  
  const router = Router()
  router.get('/admin-only', authenticateSession, requireRole('ADMIN'), (req, res) => {
    return res.json({ ok: true, message: 'Admin access granted' })
  })
  router.get('/customer-only', authenticateSession, requireRole('CUSTOMER'), (req, res) => {
    return res.json({ ok: true, message: 'Customer access granted' })
  })
  return router
}