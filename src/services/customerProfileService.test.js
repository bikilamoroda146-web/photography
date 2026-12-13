import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getProfile,
  updateProfile,
  uploadAvatar,
  deleteAvatar,
} from './customerProfileService.js'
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

describe('getProfile', () => {
  it('GETs from /api/customer/profile', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      profile: { id: 'p1', name: 'Sami', phone: '', avatarMediaId: null, avatarUrl: null, updatedAt: '2026-01-01T00:00:00Z' },
    })

    const response = await getProfile()

    expect(getSpy).toHaveBeenCalledWith('/api/customer/profile')
    expect(response.ok).toBe(true)
    expect(response.profile.name).toBe('Sami')
    expect(response.profile.avatarUrl).toBeNull()
  })

  it('returns avatarUrl when avatar exists', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      profile: {
        id: 'p1',
        name: 'Sami',
        phone: '',
        avatarMediaId: 'm1',
        avatarUrl: 'https://res.cloudinary.com/test/image/upload/v123/avatar.jpg',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    })

    const response = await getProfile()

    expect(getSpy).toHaveBeenCalledWith('/api/customer/profile')
    expect(response.ok).toBe(true)
    expect(response.profile.avatarUrl).toBe('https://res.cloudinary.com/test/image/upload/v123/avatar.jpg')
    expect(response.profile.avatarMediaId).toBe('m1')
  })

  it('throws on 401 for unauthenticated', async () => {
    const err = Object.assign(new Error('Unauthorized'), { status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(err)

    await expect(getProfile()).rejects.toThrow()
  })
})

describe('updateProfile', () => {
  it('PUTs to /api/customer/profile with name and phone', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      profile: { id: 'p1', name: 'Updated', phone: '555-1111', avatarMediaId: null, updatedAt: '2026-01-01T00:00:00Z' },
    })

    const response = await updateProfile({ name: 'Updated', phone: '555-1111' })

    expect(putSpy).toHaveBeenCalledWith('/api/customer/profile', { name: 'Updated', phone: '555-1111' })
    expect(response.ok).toBe(true)
  })

  it('throws on 400 for invalid input', async () => {
    const err = Object.assign(new Error('Invalid input'), { status: 400, code: 'REQUEST_FAILED', message: 'Invalid input' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(err)

    await expect(updateProfile({ name: '', phone: '' })).rejects.toThrow()
  })
})

describe('uploadAvatar', () => {
  it('POSTs avatar to /api/customer/avatar with CSRF token', async () => {
    const calls = []
    const file = new File(['dummy'], 'avatar.jpg', { type: 'image/jpeg' })

    mockFetch(async (url, opts) => {
      calls.push({ url, opts })
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'session:abc.sig' })
      }
      if (url.endsWith('/avatar')) {
        return mockJsonResponse({
          ok: true,
          avatar: { mediaId: 'm1', url: 'https://cloudinary.com/avatar.jpg', publicId: 'avatar_1_123' },
        })
      }
      return mockJsonResponse({ ok: true })
    })

    const response = await uploadAvatar(file)

    const csrfCall = calls.find((c) => c.url.endsWith('/csrf-token'))
    expect(csrfCall.opts.method ?? 'GET').toBe('GET')
    expect(csrfCall.opts.credentials).toBe('include')

    const uploadCall = calls.find((c) => c.url.endsWith('/avatar'))
    expect(uploadCall.opts.method).toBe('POST')
    expect(uploadCall.opts.headers['X-CSRF-Token']).toBe('session:abc.sig')
    expect(uploadCall.opts.credentials).toBe('include')
    expect(uploadCall.opts.body instanceof FormData).toBe(true)
    expect(response.ok).toBe(true)
    expect(response.avatar.mediaId).toBe('m1')
  })

  it('throws on 401 for unauthenticated', async () => {
    const file = new File(['dummy'], 'avatar.jpg', { type: 'image/jpeg' })
    mockFetch(async (url) => {
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'session:abc.sig' })
      }
      if (url.endsWith('/avatar')) {
        return new Response(JSON.stringify({ error: 'Unauthorized', message: 'Unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        })
      }
      return mockJsonResponse({ ok: true })
    })

    await expect(uploadAvatar(file)).rejects.toThrow('Unauthorized')
  })
})

describe('deleteAvatar', () => {
  it('DELETEs avatar from /api/customer/avatar with CSRF token', async () => {
    const calls = []

    mockFetch(async (url, opts) => {
      calls.push({ url, opts })
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'session:abc.sig' })
      }
      if (url.endsWith('/avatar')) {
        return mockJsonResponse({ ok: true, message: 'Avatar deleted.' })
      }
      return mockJsonResponse({ ok: true })
    })

    const response = await deleteAvatar()

    const deleteCall = calls.find((c) => c.url.endsWith('/avatar'))
    expect(deleteCall.opts.method).toBe('DELETE')
    expect(deleteCall.opts.headers['X-CSRF-Token']).toBe('session:abc.sig')
    expect(response.ok).toBe(true)
  })
})
