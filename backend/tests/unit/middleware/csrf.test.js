import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/config/env.js', () => ({
  env: {
    CSRF_COOKIE_NAME: 'csrf_token',
    CSRF_HEADER_NAME: 'x-csrf-token',
    CSRF_SECRET: 'test-secret-key-for-testing-purposes-only',
  },
}))

import { verifyCsrfToken } from '../../../src/services/csrfService.js'
import { csrfMiddleware } from '../../../src/middleware/csrf.js'

function createMockReqRes(method = 'POST') {
  const req = {
    method,
    get: vi.fn(),
  }
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }
  const next = vi.fn()
  return { req, res, next }
}

function generateTestToken(payload, secret) {
  const crypto = require('crypto')
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex')
  return `${payload}.${signature}`
}

describe('middleware/csrf.js - csrfMiddleware', () => {
  const SECRET = 'test-secret-key-for-testing-purposes-only'

  beforeEach(() => {
    vi.resetModules()
  })

  it('skips CSRF check for GET requests', () => {
    const { req, res, next } = createMockReqRes('GET')
    csrfMiddleware(req, res, next)
    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('skips CSRF check for HEAD requests', () => {
    const { req, res, next } = createMockReqRes('HEAD')
    csrfMiddleware(req, res, next)
    expect(next).toHaveBeenCalled()
  })

  it('skips CSRF check for OPTIONS requests', () => {
    const { req, res, next } = createMockReqRes('OPTIONS')
    csrfMiddleware(req, res, next)
    expect(next).toHaveBeenCalled()
  })

  it('returns 403 when CSRF cookie is missing', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockImplementation((header) => {
      if (header === 'Cookie') return ''
      if (header === 'x-csrf-token') return 'header-token'
      return null
    })
    csrfMiddleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Forbidden',
      message: 'CSRF token missing',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('returns 403 when CSRF header is missing', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockImplementation((header) => {
      if (header === 'Cookie') return 'csrf_token=cookie-token'
      if (header === 'x-csrf-token') return null
      return null
    })
    csrfMiddleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Forbidden',
      message: 'CSRF token missing',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('returns 403 when cookie and header tokens mismatch', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockImplementation((header) => {
      if (header === 'Cookie') return 'csrf_token=cookie-token'
      if (header === 'x-csrf-token') return 'different-header-token'
      return null
    })
    csrfMiddleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Forbidden',
      message: 'CSRF token mismatch',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('returns 403 when verifyCsrfToken returns false', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockImplementation((header) => {
      if (header === 'Cookie') return 'csrf_token=invalid-token'
      if (header === 'x-csrf-token') return 'invalid-token'
      return null
    })
    req.sessionTokenHash = null
    csrfMiddleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Forbidden',
      message: 'Invalid CSRF token',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('calls next() when tokens match and verifyCsrfToken returns true (preauth)', () => {
    const { req, res, next } = createMockReqRes()
    const validToken = generateTestToken('preauth:abc123', 'test-secret-key-for-testing-purposes-only')
    req.get.mockImplementation((header) => {
      if (header === 'Cookie') return `csrf_token=${validToken}`
      if (header === 'x-csrf-token') return validToken
      return null
    })
    req.sessionTokenHash = null
    csrfMiddleware(req, res, next)
    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('calls next() when session-bound token is valid', () => {
    const { req, res, next } = createMockReqRes()
    const sessionHash = 'a'.repeat(64)
    const validToken = generateTestToken(`session:${sessionHash}`, 'test-secret-key-for-testing-purposes-only')
    req.get.mockImplementation((header) => {
      if (header === 'Cookie') return `csrf_token=${validToken}`
      if (header === 'x-csrf-token') return validToken
      return null
    })
    req.sessionTokenHash = sessionHash
    csrfMiddleware(req, res, next)
    expect(next).toHaveBeenCalled()
  })
})