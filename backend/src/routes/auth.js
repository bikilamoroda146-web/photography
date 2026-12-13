import crypto from 'crypto'
import { Router } from 'express'
import { registerSchema, loginSchema, passwordResetRequestSchema, passwordResetConfirmSchema } from '../validation/authSchemas.js'
import { registerLimiter, loginLimiter, verificationResendLimiter, passwordResetLimiter, resetPasswordConfirmLimiter } from '../middleware/rateLimit.js'
import { csrfMiddleware } from '../middleware/csrf.js'
import { validateOrigin } from '../middleware/originValidation.js'
import { authenticateSession } from '../middleware/auth.js'
import { registerCustomer, verifyEmailToken, loginCustomer, logout, getSafeUser, forgotPassword, resetPassword, resendVerificationEmail } from '../services/authService.js'
import { generateSessionCsrfToken, generatePreAuthCsrfToken } from '../services/csrfService.js'
import { env } from '../config/env.js'

const router = Router()

router.get('/csrf-token', validateOrigin, (req, res) => {
  const csrfToken = generatePreAuthCsrfToken()
  const cookieOptions = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    maxAge: 15 * 60 * 1000,
    path: '/',
  }
  res.cookie(env.CSRF_COOKIE_NAME, csrfToken, cookieOptions)
  res.set('Cache-Control', 'no-store')
  return res.json({ csrfToken })
})

router.post('/register', validateOrigin, csrfMiddleware, registerLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
  }
  const result = await registerCustomer(parsed.data)
  return res.status(202).json(result)
})

router.post('/login', validateOrigin, csrfMiddleware, loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
  }
  const result = await loginCustomer(parsed.data)
  if (!result.ok) {
    return res.status(401).json({ error: 'Unauthorized', message: result.message })
  }
  const { sessionToken, user } = result
  const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex')
  const csrfToken = generateSessionCsrfToken(sessionTokenHash)
  const cookieOptions = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
    path: '/',
  }
  res.cookie(env.COOKIE_NAME, sessionToken, cookieOptions)
  res.cookie(env.CSRF_COOKIE_NAME, csrfToken, { ...cookieOptions, httpOnly: false })
  return res.json({ ok: true, user: getSafeUser(user), csrfToken })
})

router.post('/logout', validateOrigin, csrfMiddleware, authenticateSession, async (req, res) => {
  await logout(req.sessionTokenHash)
  const cookieOptions = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path: '/',
  }
  res.clearCookie(env.COOKIE_NAME, cookieOptions)
  res.clearCookie(env.CSRF_COOKIE_NAME, { ...cookieOptions, httpOnly: false })
  return res.json({ ok: true, message: 'Logged out' })
})

router.get('/verify-email', async (req, res) => {
  const token = req.query.token
  const result = await verifyEmailToken(String(token || ''))
  if (!result.ok) {
    return res.status(400).json({ error: 'Bad Request', message: 'Invalid or expired token' })
  }
  return res.json({ ok: true, message: 'Email verified' })
})

router.post('/resend-verification', validateOrigin, csrfMiddleware, verificationResendLimiter, async (req, res) => {
  const parsed = passwordResetRequestSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
  }
  try {
    await resendVerificationEmail(parsed.data)
  } catch {
    // Log internally in production; do not expose details
  }
  return res.status(202).json({ ok: true, message: 'If eligible, a verification link has been sent.' })
})

router.post('/forgot-password', validateOrigin, csrfMiddleware, passwordResetLimiter, async (req, res) => {
  const parsed = passwordResetRequestSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
  }
  const result = await forgotPassword(parsed.data)
  return res.status(202).json(result)
})

router.post('/reset-password', validateOrigin, csrfMiddleware, resetPasswordConfirmLimiter, async (req, res) => {
  const parsed = passwordResetConfirmSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
  }
  const result = await resetPassword(parsed.data)
  if (!result.ok) {
    return res.status(400).json({ error: 'Bad Request', message: result.message })
  }
  return res.json({ ok: true, message: 'Password has been reset' })
})

router.get('/me', authenticateSession, async (req, res) => {
  return res.json({ ok: true, user: getSafeUser(req.user) })
})

export default router
