import { env } from '../config/env.js'
import { verifyCsrfToken } from '../services/csrfService.js'
import { parseCookies } from '../utils/cookies.js'

export function csrfMiddleware(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const cookies = parseCookies(req.get('Cookie'))
  const cookieToken = cookies[env.CSRF_COOKIE_NAME]
  const headerToken = req.get(env.CSRF_HEADER_NAME)
  if (!cookieToken || !headerToken) {
    return res.status(403).json({ error: 'Forbidden', message: 'CSRF token missing' })
  }
  if (cookieToken !== headerToken) {
    return res.status(403).json({ error: 'Forbidden', message: 'CSRF token mismatch' })
  }
  const sessionHash = req.sessionTokenHash || null
  if (!verifyCsrfToken(cookieToken, sessionHash)) {
    return res.status(403).json({ error: 'Forbidden', message: 'Invalid CSRF token' })
  }
  next()
}
