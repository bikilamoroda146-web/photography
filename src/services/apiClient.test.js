import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { apiClient, ApiError, createApiClient } from './apiClient.js'

beforeEach(() => {
  apiClient.invalidateCsrfToken()
})

afterEach(() => {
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

describe('apiClient base URL configuration', () => {
  it('defaults to http://localhost:5000', () => {
    const client = createApiClient()
    expect(client.baseUrl).toBe('http://localhost:5000')
  })

  it('accepts an explicit baseUrl argument', () => {
    const client = createApiClient('http://explicit:9000')
    expect(client.baseUrl).toBe('http://explicit:9000')
  })
})

describe('credentials inclusion', () => {
  it('sets credentials: include on GET requests', async () => {
    mockFetch(async () => mockJsonResponse({ ok: true }))
    await apiClient.get('/api/test')
    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.credentials).toBe('include')
  })

  it('sets credentials: include on POST requests', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ ok: true }))
    await apiClient.post('/api/test', { foo: 'bar' })
    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.credentials).toBe('include')
  })
})

describe('JSON requests and responses', () => {
  it('sends JSON body on POST', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ ok: true }))
    await apiClient.post('/api/test', { name: 'Sami', email: 'sami@example.com' })
    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(opts.body)).toEqual({ name: 'Sami', email: 'sami@example.com' })
  })

  it('returns parsed JSON from GET', async () => {
    mockFetch(async () => mockJsonResponse({ ok: true, user: { id: 1 } }))
    const data = await apiClient.get('/api/auth/me')
    expect(data).toEqual({ ok: true, user: { id: 1 } })
  })

  it('returns parsed JSON from POST', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ ok: true, message: 'created' }, 201))
    const data = await apiClient.post('/api/test', { foo: 'bar' })
    expect(data).toEqual({ ok: true, message: 'created' })
  })
})

describe('CSRF token handling', () => {
  it('fetches CSRF token before state-changing request', async () => {
    const calls = []
    mockFetch(async (url, opts) => {
      calls.push({ url, opts })
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'abc123' })
      }
      return mockJsonResponse({ ok: true })
    })

    await apiClient.post('/api/auth/login', { email: 'a@b.com', password: 'secret' })

    expect(calls[0].url).toBe('http://localhost:5000/api/auth/csrf-token')
    expect(calls[0].opts.credentials).toBe('include')
    expect(calls[1].url).toBe('http://localhost:5000/api/auth/login')
    expect(calls[1].opts.headers['X-CSRF-Token']).toBe('abc123')
  })

  it('does not attach CSRF token to GET requests', async () => {
    mockFetch(async () => mockJsonResponse({ ok: true }))
    await apiClient.get('/api/auth/csrf-token')
    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.headers['X-CSRF-Token']).toBeUndefined()
  })

  it('reuses cached CSRF token across requests', async () => {
    const calls = []
    mockFetch(async (url) => {
      calls.push(url)
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'cached-token' })
      }
      return mockJsonResponse({ ok: true })
    })

    await apiClient.post('/api/auth/login', { email: 'a@b.com', password: 'secret' })
    await apiClient.post('/api/auth/logout', {})

    expect(calls).toHaveLength(3)
    expect(calls[0]).toBe('http://localhost:5000/api/auth/csrf-token')
  })

  it('invalidates CSRF token and refetches on next request', async () => {
    apiClient.setCsrfToken('manual-token')
    apiClient.invalidateCsrfToken()
    const calls = []
    mockFetch(async (url) => {
      calls.push(url)
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'new-token' })
      }
      return mockJsonResponse({ ok: true })
    })

    await apiClient.post('/api/auth/login', { email: 'a@b.com', password: 'secret' })
    expect(calls[0]).toBe('http://localhost:5000/api/auth/csrf-token')
  })
})

describe('error handling', () => {
  it('throws ApiError on 401', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ error: 'Unauthorized', message: 'Invalid session' }, 401))

    try {
      await apiClient.get('/api/auth/me')
      throw new Error('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError)
      expect(err.status).toBe(401)
      expect(err.code).toBe('UNAUTHORIZED')
      expect(err.message).toBe('Unauthorized')
    }
  })

  it('throws ApiError on 403', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ error: 'Forbidden', message: 'CSRF token missing' }, 403))

    try {
      await apiClient.post('/api/auth/login', {})
      throw new Error('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError)
      expect(err.status).toBe(403)
      expect(err.code).toBe('Forbidden')
    }
  })

  it('throws ApiError on 500', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ error: 'Internal Server Error', message: 'Something went wrong' }, 500))

    try {
      await apiClient.get('/api/auth/me')
      throw new Error('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError)
      expect(err.status).toBe(500)
    }
  })

  it('throws ApiError when server returns non-JSON error', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => ({
      ok: false,
      status: 500,
      headers: new Headers({ 'content-type': 'text/plain' }),
      async json() { throw new Error('not json') },
      async text() { return 'Internal Server Error' },
    }))

    try {
      await apiClient.get('/api/auth/me')
      throw new Error('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError)
      expect(err.status).toBe(500)
    }
  })

  it('throws ApiError when CSRF token endpoint fails', async () => {
    mockFetch(async () => mockJsonResponse({ error: 'Error' }, 500))

    try {
      await apiClient.post('/api/auth/login', {})
      throw new Error('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError)
    }
  })
})

describe('supported HTTP methods', () => {
  it('supports GET, POST, PUT, PATCH, DELETE', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ ok: true }))
    await apiClient.get('/api/test')
    await apiClient.post('/api/test', {})
    await apiClient.put('/api/test', {})
    await apiClient.patch('/api/test', {})
    await apiClient.delete('/api/test')

    const methods = globalThis.fetch.mock.calls.map(([, opts]) => opts.method)
    expect(methods).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
  })
})

describe('FormData upload requests', () => {
  it('passes FormData unchanged without a manual Content-Type', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ ok: true, media: { id: 'm1' } }, 201))

    const formData = new FormData()
    formData.append('image', new File(['test'], 'test.jpg', { type: 'image/jpeg' }))

    await apiClient.upload('/api/admin/portfolio/upload', formData)

    const [url, opts] = globalThis.fetch.mock.calls[0]
    expect(url).toBe('http://localhost:5000/api/admin/portfolio/upload')
    expect(opts.method).toBe('POST')
    expect(opts.body).toBe(formData)
    expect(opts.headers['Content-Type']).toBeUndefined()
  })

  it('preserves CSRF header and credentials on upload', async () => {
    apiClient.setCsrfToken('session-token')
    mockFetch(async () => mockJsonResponse({ ok: true }, 201))

    const formData = new FormData()
    formData.append('image', new File(['test'], 'test.jpg', { type: 'image/jpeg' }))

    await apiClient.upload('/api/admin/portfolio/upload', formData)

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.headers['X-CSRF-Token']).toBe('session-token')
    expect(opts.credentials).toBe('include')
  })

  it('fetches a CSRF token before upload when none is cached', async () => {
    const calls = []
    mockFetch(async (url, opts) => {
      calls.push({ url, opts })
      if (url.endsWith('/csrf-token')) {
        return mockJsonResponse({ csrfToken: 'fetched-token' })
      }
      return mockJsonResponse({ ok: true }, 201)
    })

    const formData = new FormData()
    formData.append('image', new File(['test'], 'test.jpg', { type: 'image/jpeg' }))

    await apiClient.upload('/api/admin/portfolio/upload', formData)

    expect(calls[0].url).toBe('http://localhost:5000/api/auth/csrf-token')
    expect(calls[1].opts.headers['X-CSRF-Token']).toBe('fetched-token')
    expect(calls[1].opts.body).toBe(formData)
  })

  it('returns parsed JSON from a successful upload', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ ok: true, media: { id: 'm1' } }, 201))

    const formData = new FormData()
    formData.append('image', new File(['test'], 'test.jpg', { type: 'image/jpeg' }))

    const data = await apiClient.upload('/api/admin/portfolio/upload', formData)

    expect(data).toEqual({ ok: true, media: { id: 'm1' } })
  })

  it('throws ApiError with parsed message on upload failure', async () => {
    apiClient.setCsrfToken('test-csrf-token')
    mockFetch(async () => mockJsonResponse({ error: 'Bad Request', message: 'A valid image file is required.' }, 400))

    const formData = new FormData()
    formData.append('image', new File(['test'], 'test.jpg', { type: 'image/jpeg' }))

    await expect(apiClient.upload('/api/admin/portfolio/upload', formData)).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'A valid image file is required.',
    })
  })
})
