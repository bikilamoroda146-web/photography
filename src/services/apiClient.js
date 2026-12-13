const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'

class ApiError extends Error {
  constructor(message, { status, code } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function createApiClient(baseUrl = API_BASE_URL) {
  let csrfToken = null
  let csrfPromise = null

  async function ensureCsrfToken() {
    if (csrfToken) return csrfToken
    if (csrfPromise) return csrfPromise
    csrfPromise = (async () => {
      const res = await fetch(`${baseUrl}/api/auth/csrf-token`, {
        credentials: 'include',
      })
      if (!res.ok) {
        throw new ApiError('Failed to obtain CSRF token', { status: res.status })
      }
      const data = await res.json()
      if (!data || !data.csrfToken) {
        throw new ApiError('CSRF token not returned by server', { status: res.status })
      }
      csrfToken = data.csrfToken
      csrfPromise = null
      return csrfToken
    })()
    return csrfPromise
  }

  function invalidateCsrfToken() {
    csrfToken = null
    csrfPromise = null
  }

  function setCsrfToken(token) {
    csrfToken = token
    csrfPromise = null
  }

  async function request(method, url, body, { formData = false } = {}) {
    const isStateChanging = !['GET', 'HEAD', 'OPTIONS'].includes(method)
    const headers = {}

    if (!formData) {
      headers['Content-Type'] = 'application/json'
    }

    if (isStateChanging) {
      const token = await ensureCsrfToken()
      headers['X-CSRF-Token'] = token
    }

    const fetchOptions = {
      method,
      headers,
      credentials: 'include',
    }
    if (body !== undefined) {
      fetchOptions.body = formData ? body : JSON.stringify(body)
    }

    const res = await fetch(`${baseUrl}${url}`, fetchOptions)

    if (res.status === 401) {
      invalidateCsrfToken()
      throw new ApiError('Unauthorized', { status: 401, code: 'UNAUTHORIZED' })
    }

    if (res.status === 403) {
      const text = await res.text()
      let message = 'Forbidden'
      let code = 'FORBIDDEN'
      try {
        const data = JSON.parse(text)
        message = data.message || message
        code = data.error || code
      } catch {}
      invalidateCsrfToken()
      throw new ApiError(message, { status: 403, code })
    }

    if (!res.ok) {
      const text = await res.text()
      let message = `Request failed with status ${res.status}`
      let code = 'REQUEST_FAILED'
      try {
        const data = JSON.parse(text)
        message = data.message || message
        code = data.error || code
      } catch {}
      throw new ApiError(message, { status: res.status, code })
    }

    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      return res.json()
    }
    return res.text()
  }

  return {
    baseUrl,
    get: (url) => request('GET', url),
    post: (url, body) => request('POST', url, body),
    put: (url, body) => request('PUT', url, body),
    patch: (url, body) => request('PATCH', url, body),
    delete: (url) => request('DELETE', url),
    upload: (url, formData) => request('POST', url, formData, { formData: true }),
    invalidateCsrfToken,
    setCsrfToken,
  }
}

export const apiClient = createApiClient()
export { ApiError, createApiClient }
