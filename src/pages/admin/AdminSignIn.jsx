import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { EMAIL_RE, Field, inputCls } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'

export default function AdminSignIn() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, loading: authLoading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(event) {
    event.preventDefault()
    if (!EMAIL_RE.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await login({ email, password })
      if (result.ok) {
        if (result.user.role === 'ADMIN') {
          navigate(location.state?.from || '/admin', { replace: true })
        } else {
          setError('Admin access required.')
          setBusy(false)
        }
      } else {
        setError(result.error || 'Unable to sign in.')
        setBusy(false)
      }
    } catch (startError) {
      setError(startError.message || 'Unable to sign in.')
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-char px-4 py-10 text-ivory">
      <section className="w-full max-w-md border border-beige/40 bg-ivory p-7 text-char sm:p-10">
        <Link to="/" className="font-serif text-xl tracking-[.2em]">SAMI</Link>
        <p className="mt-1 text-[9px] uppercase tracking-[.3em] text-muted">Studio administration</p>
        <h1 className="mt-7 font-serif text-3xl">Admin sign in</h1>
        <p className="mt-3 text-sm leading-6 text-muted">Sign in with your administrator account to access the studio dashboard.</p>
        {error && <p role="alert" className="mt-4 border border-red-800/30 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <form className="mt-6 space-y-4 text-left" onSubmit={onSubmit} noValidate>
          <Field id="asi-email" label="Email address">
            <input id="asi-email" type="email" autoComplete="email" required className={inputCls} value={email}
              onChange={(event) => { setEmail(event.target.value); setError('') }} />
          </Field>
          <Field id="asi-password" label="Password">
            <div className="relative">
              <input id="asi-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required
                className={`${inputCls} pr-12`} value={password}
                onChange={(event) => { setPassword(event.target.value); setError('') }} />
              <button type="button" onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-char">
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </Field>
          <button type="submit" disabled={busy || authLoading} className="min-h-12 w-full bg-char px-5 py-3 text-xs uppercase tracking-widest text-ivory transition hover:bg-dark disabled:opacity-60">
            {busy || authLoading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
        <Link to="/" className="mt-5 inline-flex min-h-10 items-center text-xs text-muted hover:text-gold">← Return to public site</Link>
      </section>
    </main>
  )
}
