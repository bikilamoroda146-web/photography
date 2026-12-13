import { apiClient } from './apiClient.js'

export async function registerCustomer({ email, password, name }) {
  return apiClient.post('/api/auth/register', { email, password, name })
}

export async function loginCustomer({ email, password }) {
  const response = await apiClient.post('/api/auth/login', { email, password })
  apiClient.setCsrfToken(response.csrfToken)
  return response
}

export async function logout() {
  const response = await apiClient.post('/api/auth/logout')
  apiClient.invalidateCsrfToken()
  return response
}

export async function getCurrentUser() {
  return apiClient.get('/api/auth/me')
}

export async function verifyEmail(token) {
  return apiClient.get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
}

export async function resendVerification(email) {
  return apiClient.post('/api/auth/resend-verification', { email })
}

export async function forgotPassword(email) {
  return apiClient.post('/api/auth/forgot-password', { email })
}

export async function resetPassword({ token, password }) {
  return apiClient.post('/api/auth/reset-password', { token, password })
}
