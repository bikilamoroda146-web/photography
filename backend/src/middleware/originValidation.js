import { env } from '../config/env.js'

const allowedOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)

export function validateOrigin(req, res, next) {
  const origin = req.get('Origin')
  if (!origin) {
    return next()
  }
  if (!allowedOrigins.includes(origin)) {
    return res.status(403).json({ error: 'Forbidden', message: 'Origin not allowed' })
  }
  next()
}
