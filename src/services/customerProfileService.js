import { apiClient } from './apiClient.js'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'

export async function getProfile() {
  return apiClient.get('/api/customer/profile')
}

export async function updateProfile({ name, phone }) {
  return apiClient.put('/api/customer/profile', { name, phone })
}

export async function uploadAvatar(file) {
  const formData = new FormData()
  formData.append('avatar', file)

  const token = await (async () => {
    const res = await fetch(`${API_BASE_URL}/api/auth/csrf-token`, {
      credentials: 'include',
    })
    if (!res.ok) {
      throw new Error('Failed to obtain CSRF token')
    }
    const data = await res.json()
    return data.csrfToken
  })()

  const res = await fetch(`${API_BASE_URL}/api/customer/avatar`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': token,
    },
    body: formData,
  })

  if (res.status === 401) {
    throw new Error('Unauthorized')
  }

  if (!res.ok) {
    const text = await res.text()
    let message = `Request failed with status ${res.status}`
    try {
      const data = JSON.parse(text)
      message = data.message || message
    } catch {}
    throw new Error(message)
  }

  return res.json()
}

export async function deleteAvatar() {
  const token = await (async () => {
    const res = await fetch(`${API_BASE_URL}/api/auth/csrf-token`, {
      credentials: 'include',
    })
    if (!res.ok) {
      throw new Error('Failed to obtain CSRF token')
    }
    const data = await res.json()
    return data.csrfToken
  })()

  const res = await fetch(`${API_BASE_URL}/api/customer/avatar`, {
    method: 'DELETE',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': token,
    },
  })

  if (res.status === 401) {
    throw new Error('Unauthorized')
  }

  if (!res.ok) {
    const text = await res.text()
    let message = `Request failed with status ${res.status}`
    try {
      const data = JSON.parse(text)
      message = data.message || message
    } catch {}
    throw new Error(message)
  }

  return res.json()
}
