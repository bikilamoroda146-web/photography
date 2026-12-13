import { prisma } from '../lib/prisma.js'
import { env } from '../config/env.js'
import { hashToken } from '../utils/crypto.js'
import { parseCookies } from '../utils/cookies.js'

export async function authenticateSession(req, res, next) {
  const cookies = parseCookies(req.get('Cookie'))
  const sessionToken = cookies[env.COOKIE_NAME]
  if (!sessionToken) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' })
  }
  const tokenHash = hashToken(sessionToken)
  const now = new Date()
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: { include: { customerProfile: true } } },
  })
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' })
  }
  if (!session.user) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' })
  }
  if (session.revokedAt || session.expiresAt <= now) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' })
  }
  req.user = session.user
  req.sessionTokenHash = tokenHash
  req.sessionId = session.id
  next()
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' })
    }
    const userRole = req.user.role
    if (!allowedRoles.includes(userRole)) {
      return res.status(403).json({ error: 'Forbidden', message: 'Insufficient permissions' })
    }
    next()
  }
}