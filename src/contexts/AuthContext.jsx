import { createContext, useContext, useEffect, useState } from 'react'
import {
  loginCustomer as apiLogin,
  logout as apiLogout,
  getCurrentUser as apiGetCurrentUser,
  registerCustomer as apiRegister,
  verifyEmail as apiVerifyEmail,
  resendVerification as apiResendVerification,
  forgotPassword as apiForgotPassword,
  resetPassword as apiResetPassword,
} from '../services/authService.js'

const AuthContext = createContext(null)

function normalizeUser(backendUser) {
  return {
    ...backendUser,
    role: backendUser.role ? String(backendUser.role).toLowerCase() : backendUser.role,
  }
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let mounted = true

    async function restoreSession() {
      try {
        setError(null)
        const response = await apiGetCurrentUser()
        if (mounted && response.ok) {
          setUser(normalizeUser(response.user))
        } else if (mounted) {
          setUser(null)
        }
      } catch (err) {
        if (mounted) {
          setUser(null)
          if (err.status !== 401) {
            setError(err.message || 'Session restoration failed')
          }
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    restoreSession()
    return () => { mounted = false }
  }, [])

  async function login({ email, password }) {
    setError(null)
    try {
      const response = await apiLogin({ email, password })
      setUser(normalizeUser(response.user))
      return { ok: true, user: response.user }
    } catch (err) {
      if (err.status === 401) {
        setError('Invalid email or password.')
      } else {
        setError(err.message || 'Unable to sign in. Please try again.')
      }
      return { ok: false, error: err.message || 'Unable to sign in.' }
    }
  }

  async function register({ email, password, name }) {
    setError(null)
    try {
      const response = await apiRegister({ email, password, name })
      return { ok: true, message: response.message }
    } catch (err) {
      setError(err.message || 'Unable to create account. Please try again.')
      return { ok: false, error: err.message || 'Unable to create account.' }
    }
  }

  async function handleLogout() {
    setError(null)
    try {
      await apiLogout()
    } catch {}
    setUser(null)
  }

  async function verifyEmail(token) {
    setError(null)
    try {
      const response = await apiVerifyEmail(token)
      return { ok: true, message: response.message }
    } catch (err) {
      setError(err.message || 'Email verification failed.')
      return { ok: false, error: err.message || 'Email verification failed.' }
    }
  }

  async function resendVerification(email) {
    setError(null)
    try {
      const response = await apiResendVerification(email)
      return { ok: true, message: response.message }
    } catch (err) {
      setError(err.message || 'Unable to resend verification email.')
      return { ok: false, error: err.message || 'Unable to resend verification email.' }
    }
  }

  async function forgotPassword(email) {
    setError(null)
    try {
      const response = await apiForgotPassword(email)
      return { ok: true, message: response.message }
    } catch (err) {
      setError(err.message || 'Unable to process password reset request.')
      return { ok: false, error: err.message || 'Unable to process password reset request.' }
    }
  }

  async function resetPassword({ token, password }) {
    setError(null)
    try {
      const response = await apiResetPassword({ token, password })
      return { ok: true, message: response.message }
    } catch (err) {
      setError(err.message || 'Unable to reset password.')
      return { ok: false, error: err.message || 'Unable to reset password.' }
    }
  }

  const value = {
    user,
    loading,
    error,
    login,
    logout: handleLogout,
    register,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
    clearError: () => setError(null),
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
