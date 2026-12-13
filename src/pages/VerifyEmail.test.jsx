import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import VerifyEmail from './VerifyEmail.jsx'
import { useAuth } from '../contexts/AuthContext'

vi.mock('../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

function renderVerifyEmail(searchParams = {}) {
  const initialEntries = [`/verify-email?${new URLSearchParams(searchParams).toString()}`]
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <VerifyEmail />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuth.mockReturnValue({
    verifyEmail: vi.fn().mockResolvedValue({ ok: true, message: 'Email verified' }),
    loading: false,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('VerifyEmail', () => {
  it('shows loading state initially', () => {
    renderVerifyEmail({ token: 'valid-token-123' })
    expect(screen.getByText('Verifying…')).toBeInTheDocument()
    expect(screen.getByText('Email Verification')).toBeInTheDocument()
  })

  it('shows success message on verification success', async () => {
    renderVerifyEmail({ token: 'valid-token-123' })
    const successMessage = await screen.findByText('Your email has been verified. You can now sign in.')
    expect(successMessage).toBeInTheDocument()
    expect(screen.getByText('Sign In')).toBeInTheDocument()
    expect(screen.getByText('← Back to site')).toBeInTheDocument()
  })

  it('calls verifyEmail with token from query params', async () => {
    renderVerifyEmail({ token: 'test-token-456' })
    await waitFor(() => expect(useAuth().verifyEmail).toHaveBeenCalledWith('test-token-456'))
  })

  it('shows error message when token is missing', async () => {
    renderVerifyEmail({})
    const errorMessage = await screen.findByText('Verification link is missing or malformed. Please request a new one.')
    expect(errorMessage).toBeInTheDocument()
    expect(screen.getByText('Request new verification link')).toBeInTheDocument()
    expect(screen.getByText('← Back to site')).toBeInTheDocument()
  })

  it('shows error message when verification fails', async () => {
    useAuth.mockReturnValue({
      verifyEmail: vi.fn().mockResolvedValue({ ok: false, error: 'Invalid or expired token' }),
      loading: false,
    })
    renderVerifyEmail({ token: 'expired-token' })
    const errorMessage = await screen.findByText('Invalid or expired token')
    expect(errorMessage).toBeInTheDocument()
    expect(screen.getByText('Request new verification link')).toBeInTheDocument()
  })

  it('shows error message when verifyEmail throws', async () => {
    useAuth.mockReturnValue({
      verifyEmail: vi.fn().mockRejectedValue(new Error('Network error')),
      loading: false,
    })
    renderVerifyEmail({ token: 'valid-token' })
    const errorMessage = await screen.findByText('Network error')
    expect(errorMessage).toBeInTheDocument()
  })

  it('does not call verifyEmail twice in StrictMode', async () => {
    let callCount = 0
    useAuth.mockReturnValue({
      verifyEmail: vi.fn().mockImplementation(async () => {
        callCount++
        await new Promise((r) => setTimeout(r, 10))
        return { ok: true, message: 'Email verified' }
      }),
      loading: false,
    })
    renderVerifyEmail({ token: 'strict-token' })
    await waitFor(() => expect(screen.getByText('Your email has been verified. You can now sign in.')).toBeInTheDocument())
    expect(callCount).toBe(1)
  })

  it('does not expose token in UI', async () => {
    renderVerifyEmail({ token: 'secret-token-123' })
    await waitFor(() => expect(screen.getByText('Your email has been verified. You can now sign in.')).toBeInTheDocument())
    expect(screen.queryByText('secret-token-123')).not.toBeInTheDocument()
    expect(screen.queryByText('token')).not.toBeInTheDocument()
  })
})