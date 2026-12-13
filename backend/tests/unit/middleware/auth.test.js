import { describe, it, expect, vi } from 'vitest'

vi.mock('../../../src/config/env.js', () => ({
  env: {
    COOKIE_NAME: 'session_token',
    CSRF_COOKIE_NAME: 'csrf_token',
    CSRF_HEADER_NAME: 'x-csrf-token',
  },
}))

import { requireRole } from '../../../src/middleware/auth.js'

function createMockReqRes() {
  const req = { user: null }
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }
  const next = vi.fn()
  return { req, res, next }
}

describe('middleware/auth.js - requireRole', () => {
  it('returns 401 when req.user is missing', () => {
    const { req, res, next } = createMockReqRes()
    req.user = null
    const middleware = requireRole('CUSTOMER')
    middleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Unauthorized',
      message: 'Authentication required',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('returns 401 when req.user is undefined', () => {
    const { req, res, next } = createMockReqRes()
    req.user = undefined
    const middleware = requireRole('CUSTOMER')
    middleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('returns 403 when user role is not in allowed roles', () => {
    const { req, res, next } = createMockReqRes()
    req.user = { role: 'CUSTOMER' }
    const middleware = requireRole('ADMIN')
    middleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Forbidden',
      message: 'Insufficient permissions',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('calls next() when user has exact matching role', () => {
    const { req, res, next } = createMockReqRes()
    req.user = { role: 'CUSTOMER' }
    const middleware = requireRole('CUSTOMER')
    middleware(req, res, next)
    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('calls next() when user has one of multiple allowed roles', () => {
    const { req, res, next } = createMockReqRes()
    req.user = { role: 'CUSTOMER' }
    const middleware = requireRole('CUSTOMER', 'ADMIN')
    middleware(req, res, next)
    expect(next).toHaveBeenCalled()
  })

  it('calls next() for ADMIN when both CUSTOMER and ADMIN allowed', () => {
    const { req, res, next } = createMockReqRes()
    req.user = { role: 'ADMIN' }
    const middleware = requireRole('CUSTOMER', 'ADMIN')
    middleware(req, res, next)
    expect(next).toHaveBeenCalled()
  })

  it('returns 403 for unknown role', () => {
    const { req, res, next } = createMockReqRes()
    req.user = { role: 'UNKNOWN' }
    const middleware = requireRole('CUSTOMER', 'ADMIN')
    middleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })
})