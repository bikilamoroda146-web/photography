import { describe, it, expect, vi } from 'vitest'

vi.mock('../../../src/config/env.js', () => ({
  env: {
    CORS_ORIGINS: 'http://localhost:5173,https://example.com',
  },
}))

import { validateOrigin } from '../../../src/middleware/originValidation.js'

function createMockReqRes() {
  const req = {
    get: vi.fn(),
  }
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }
  const next = vi.fn()
  return { req, res, next }
}

describe('middleware/originValidation.js - validateOrigin', () => {

  it('allows request with no Origin header', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue(null)
    validateOrigin(req, res, next)
    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('allows request with allowed Origin', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue('http://localhost:5173')
    validateOrigin(req, res, next)
    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('allows request with another allowed Origin', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue('https://example.com')
    validateOrigin(req, res, next)
    expect(next).toHaveBeenCalled()
  })

  it('rejects request with unapproved Origin', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue('http://evil.com')
    validateOrigin(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Forbidden',
      message: 'Origin not allowed',
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects request with similar but unapproved Origin', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue('http://localhost:5174')
    validateOrigin(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('handles Origins with trailing slashes correctly', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue('http://localhost:5173/')
    validateOrigin(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('case-sensitive Origin matching', () => {
    const { req, res, next } = createMockReqRes()
    req.get.mockReturnValue('HTTP://LOCALHOST:5173')
    validateOrigin(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })
})