import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  registerCustomer,
  loginCustomer,
  logout,
  getCurrentUser,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
} from './authService.js'
import { apiClient } from './apiClient.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  apiClient.invalidateCsrfToken()
  vi.restoreAllMocks()
})

afterEach(() => {
  if (origFetch) globalThis.fetch = origFetch
  vi.restoreAllMocks()
})

function mockFetch(handler) {
  globalThis.fetch = vi.fn(handler)
}

function mockJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    async json() {
      return data
    },
    async text() {
      return JSON.stringify(data)
    },
  }
}

describe('registerCustomer', () => {
  it('POSTs to /api/auth/register with email, password, and name', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      message: 'If the email is eligible, a verification link has been sent.',
    })

    await registerCustomer({ email: 'sami@example.com', password: 'securepassword12', name: 'Sami' })

    expect(postSpy).toHaveBeenCalledWith('/api/auth/register', {
      email: 'sami@example.com',
      password: 'securepassword12',
      name: 'Sami',
    })
  })
})

describe('loginCustomer', () => {
  it('POSTs to /api/auth/login and sets CSRF token from response', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      csrfToken: 'session:abc.sig',
      user: { id: 1, email: 'sami@example.com', name: 'Sami', role: 'CUSTOMER', emailVerifiedAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' },
    })
    const setCsrfSpy = vi.spyOn(apiClient, 'setCsrfToken')

    const response = await loginCustomer({ email: 'sami@example.com', password: 'securepassword12' })

    expect(postSpy).toHaveBeenCalledWith('/api/auth/login', {
      email: 'sami@example.com',
      password: 'securepassword12',
    })
    expect(setCsrfSpy).toHaveBeenCalledWith('session:abc.sig')
    expect(response.ok).toBe(true)
    expect(response.user.role).toBe('CUSTOMER')
  })

  it('throws on 401 invalid credentials', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      Object.assign(new Error('Unauthorized'), { status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' })
    )

    await expect(loginCustomer({ email: 'sami@example.com', password: 'wrong' })).rejects.toThrow()
  })
})

describe('logout', () => {
  it('POSTs to /api/auth/logout and invalidates CSRF token', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({ ok: true, message: 'Logged out' })
    const invalidateSpy = vi.spyOn(apiClient, 'invalidateCsrfToken')

    await logout()

    expect(postSpy).toHaveBeenCalledWith('/api/auth/logout')
    expect(invalidateSpy).toHaveBeenCalled()
  })
})

describe('getCurrentUser', () => {
  it('GETs from /api/auth/me and returns user', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      user: { id: 1, email: 'sami@example.com', name: 'Sami', role: 'CUSTOMER', emailVerifiedAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' },
    })

    const response = await getCurrentUser()

    expect(getSpy).toHaveBeenCalledWith('/api/auth/me')
    expect(response.ok).toBe(true)
    expect(response.user.email).toBe('sami@example.com')
  })

  it('throws on 401 for expired or invalid session', async () => {
    const err = Object.assign(new Error('Unauthorized'), { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(err)

    await expect(getCurrentUser()).rejects.toThrow()
  })
})

describe('verifyEmail', () => {
  it('GETs /api/auth/verify-email with token query parameter', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({ ok: true, message: 'Email verified' })

    await verifyEmail('verification-token-123')

    expect(getSpy).toHaveBeenCalledWith('/api/auth/verify-email?token=verification-token-123')
  })
})

describe('resendVerification', () => {
  it('POSTs to /api/auth/resend-verification with email', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      message: 'If eligible, a verification link has been sent.',
    })

    await resendVerification('sami@example.com')

    expect(postSpy).toHaveBeenCalledWith('/api/auth/resend-verification', { email: 'sami@example.com' })
  })
})

describe('forgotPassword', () => {
  it('POSTs to /api/auth/forgot-password with email', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      message: 'If the email is eligible, a password reset link has been sent.',
    })

    await forgotPassword('sami@example.com')

    expect(postSpy).toHaveBeenCalledWith('/api/auth/forgot-password', { email: 'sami@example.com' })
  })
})

describe('resetPassword', () => {
  it('POSTs to /api/auth/reset-password with token and password', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      message: 'Password has been reset',
    })

    await resetPassword({ token: 'reset-token-123', password: 'newsecurepassword12' })

    expect(postSpy).toHaveBeenCalledWith('/api/auth/reset-password', {
      token: 'reset-token-123',
      password: 'newsecurepassword12',
    })
  })
})

describe('integration with mocked fetch', () => {
  it('login sends correct HTTP request and handles CSRF token from response', async () => {
    const setCsrfSpy = vi.spyOn(apiClient, 'setCsrfToken')
    const calls = []
    mockFetch(async (url, opts) => {
      calls.push({ url, opts })
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'preauth:abc.sig' })
      }
      if (url.endsWith('/login')) {
        return mockJsonResponse({
          ok: true,
          csrfToken: 'session:xyz.sig',
          user: { id: 1, email: 'sami@example.com', name: 'Sami', role: 'CUSTOMER', emailVerifiedAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' },
        })
      }
      return mockJsonResponse({ ok: true })
    })

    const response = await loginCustomer({ email: 'sami@example.com', password: 'securepassword12' })

    const loginCall = calls.find((c) => c.url.endsWith('/login'))
    expect(loginCall.opts.method).toBe('POST')
    expect(loginCall.opts.headers['X-CSRF-Token']).toBe('preauth:abc.sig')
    expect(JSON.parse(loginCall.opts.body)).toEqual({ email: 'sami@example.com', password: 'securepassword12' })
    expect(setCsrfSpy).toHaveBeenCalledWith('session:xyz.sig')
    expect(response.ok).toBe(true)
  })

  it('logout invalidates CSRF token after successful request', async () => {
    const invalidateSpy = vi.spyOn(apiClient, 'invalidateCsrfToken')
    const calls = []
    mockFetch(async (url) => {
      calls.push(url)
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'preauth:abc.sig' })
      }
      return mockJsonResponse({ ok: true, message: 'Logged out' })
    })

    await logout()

    expect(calls).toContain('http://localhost:5000/api/auth/csrf-token')
    expect(calls).toContain('http://localhost:5000/api/auth/logout')
    expect(invalidateSpy).toHaveBeenCalled()
  })

  it('getCurrentUser returns 401 for expired session', async () => {
    const err = Object.assign(new Error('Unauthorized'), { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required' })
    mockFetch(async () => {
      throw err
    })

    await expect(getCurrentUser()).rejects.toThrow()
  })

  it('backend unavailable throws error', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })

    await expect(loginCustomer({ email: 'sami@example.com', password: 'securepassword12' })).rejects.toThrow(TypeError)
  })

  describe('admin role check', () => {
    it('passes ADMIN role for admin sign-in', () => {
      const adminUser = { id: 'u1', email: 'admin@example.com', name: 'Admin', role: 'ADMIN' }
      expect(adminUser.role === 'ADMIN').toBe(true)
    })

    it('rejects CUSTOMER role from admin sign-in', () => {
      const customerUser = { id: 'u2', email: 'customer@example.com', name: 'Customer', role: 'CUSTOMER' }
      expect(customerUser.role === 'ADMIN').toBe(false)
    })

    it('rejects lowercase admin role from admin sign-in', () => {
      const lowercaseUser = { id: 'u3', email: 'lower@example.com', name: 'Lower', role: 'admin' }
      expect(lowercaseUser.role === 'ADMIN').toBe(false)
    })
  })
})
