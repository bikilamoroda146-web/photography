import crypto from 'crypto'
import { env } from '../config/env.js'

function sign(payload) {
  return crypto.createHmac('sha256', env.CSRF_SECRET || 'dev-csrf-secret').update(payload).digest('hex')
}

export function generatePreAuthCsrfToken() {
  const nonce = crypto.randomBytes(16).toString('hex')
  const payload = `preauth:${nonce}`
  const signature = sign(payload)
  return `${payload}.${signature}`
}

export function generateSessionCsrfToken(sessionTokenHash) {
  const payload = `session:${sessionTokenHash}`
  const signature = sign(payload)
  return `${payload}.${signature}`
}

export function verifyCsrfToken(token, expectedSessionHash = null) {
  if (typeof token !== 'string' || !token.includes('.')) return false
  const idx = token.lastIndexOf('.')
  const payload = token.slice(0, idx)
  const sig = token.slice(idx + 1)
  const expected = sign(payload)
  if (!/^[0-9a-f]+$/i.test(sig) || sig.length !== expected.length) return false
  if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) return false
  if (payload.startsWith('session:')) {
    if (!expectedSessionHash) return false
    return payload === `session:${expectedSessionHash}`
  }
  if (payload.startsWith('preauth:')) return true
  return false
}
