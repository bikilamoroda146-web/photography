import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import SignIn from './SignIn.jsx'
import { useAuth } from '../contexts/AuthContext'

vi.mock('../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

function renderSignIn(initialState = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/signin', state: initialState }]}>
      <SignIn />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuth.mockReturnValue({
    login: vi.fn().mockResolvedValue({ ok: true, user: { id: '1', email: 'test@example.com', role: 'customer' } }),
    resendVerification: vi.fn().mockResolvedValue({ ok: true, message: 'Verification email sent.' }),
    loading: false,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SignIn', () => {
  it('renders sign in form', () => {
    renderSignIn()
    expect(screen.getByText('Welcome Back.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email address')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('shows registered message when coming from signup', async () => {
    renderSignIn({ registered: true })
    await waitFor(() => expect(screen.getByText('Your account was created. Sign in with your email and password.')).toBeInTheDocument())
  })

  it('validates email format', async () => {
    renderSignIn()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'invalid-email' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
  })

  it('validates password required', async () => {
    renderSignIn()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'test@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Enter your password.')).toBeInTheDocument()
  })

  it('calls login on valid submit', async () => {
    renderSignIn()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(useAuth().login).toHaveBeenCalledWith({ email: 'test@example.com', password: 'password123' }))
  })

  describe('resend verification', () => {
    it('shows resend option when link clicked', async () => {
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByText('Enter your email to receive a new verification link.')).toBeInTheDocument())
      expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /send verification email/i })).toBeInTheDocument()
    })

    it('validates email format in resend form', async () => {
      const user = userEvent.setup()
      renderSignIn()
      await user.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      await user.type(screen.getByPlaceholderText('you@example.com'), 'invalid-email')
      await user.click(screen.getByRole('button', { name: /send verification email/i }))
      expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
    })

    it('calls resendVerification on valid submit', async () => {
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'test@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /send verification email/i }))
      await waitFor(() => expect(useAuth().resendVerification).toHaveBeenCalledWith('test@example.com'))
    })

    it('shows generic success message on resend success', async () => {
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'test@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /send verification email/i }))
      const successMessage = await screen.findByText(/if an account with that email exists and isn't verified, a new verification link has been sent/i)
      expect(successMessage).toBeInTheDocument()
      expect(successMessage).toHaveClass('text-green-700')
    })

    it('shows error message on resend failure', async () => {
      useAuth.mockReturnValue({
        login: vi.fn(),
        resendVerification: vi.fn().mockResolvedValue({ ok: false, error: 'Unable to resend.' }),
        loading: false,
      })
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'test@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /send verification email/i }))
      const errorMessage = await screen.findByText('Unable to resend.')
      expect(errorMessage).toBeInTheDocument()
      expect(errorMessage).toHaveClass('text-red-700')
    })

    it('shows loading state during resend', async () => {
      let resolveResend
      const resendPromise = new Promise((resolve) => { resolveResend = resolve })
      useAuth.mockReturnValue({
        login: vi.fn(),
        resendVerification: vi.fn().mockReturnValue(resendPromise),
        loading: false,
      })
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'test@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /send verification email/i }))
      expect(screen.getByRole('button', { name: /sending/i })).toBeInTheDocument()
      resolveResend({ ok: true, message: 'Verification email sent.' })
      await waitFor(() => expect(screen.queryByRole('button', { name: /sending/i })).not.toBeInTheDocument())
    })

    it('can go back to sign in from resend form', async () => {
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByText('Enter your email to receive a new verification link.')).toBeInTheDocument())
      fireEvent.click(screen.getByText('Back to sign in'))
      expect(screen.queryByText('Enter your email to receive a new verification link.')).not.toBeInTheDocument()
    })

    it('clears resend email when going back', async () => {
      renderSignIn()
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'test@example.com' } })
      fireEvent.click(screen.getByText('Back to sign in'))
      fireEvent.click(screen.getByText("Haven't received a verification email?"))
      await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument())
      expect(screen.getByPlaceholderText('you@example.com')).toHaveValue('')
    })
  })
})