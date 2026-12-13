import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { CheckCircle, XCircle, Loader2, AlertCircle } from 'lucide-react'
import { G } from '../data/data'
import { useAuth } from '../contexts/AuthContext'

export default function VerifyEmail() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get('token')
  const { verifyEmail, loading: authLoading } = useAuth()
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const verifiedRef = useRef(false)

  useEffect(() => {
    async function run() {
      if (verifiedRef.current) return
      if (!token) {
        setStatus('error')
        setMessage('Verification link is missing or malformed. Please request a new one.')
        return
      }
      verifiedRef.current = true
      try {
        const result = await verifyEmail(token)
        if (result.ok) {
          setStatus('success')
          setMessage('Your email has been verified. You can now sign in.')
        } else {
          setStatus('error')
          setMessage(result.error || 'Verification failed. The link may have expired or already been used.')
        }
      } catch (error) {
        setStatus('error')
        setMessage(error.message || 'Unable to verify. Please try again or request a new link.')
      }
    }
    run()
  }, [token, verifyEmail])

  const Icon = status === 'success' ? CheckCircle : status === 'error' ? XCircle : Loader2
  const iconColor = status === 'success' ? 'text-green-600' : status === 'error' ? 'text-red-600' : 'text-gold'

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10" style={{ background: G.landscape }}>
      <div className="fade w-full max-w-sm border border-beige/50 bg-ivory p-8 text-center sm:p-10">
        <p className="font-serif text-2xl tracking-widest">SAMI</p>
        <h1 className="mt-4 font-serif text-2xl">Email Verification</h1>
        <div className="mt-6 flex justify-center">
          <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${iconColor} bg-opacity-10`}>
            <Icon size={32} />
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-char" role="status">{message}</p>
        {status === 'loading' && (
          <div className="mt-4 flex justify-center" role="status" aria-live="polite">
            <Loader2 size={24} className="animate-spin text-gold" />
            <span className="sr-only">Verifying…</span>
          </div>
        )}
        {status === 'success' && (
          <div className="mt-6 space-y-3">
            <Link
              to="/signin"
              className="inline-block min-h-11 w-full bg-gold py-3 text-xs uppercase tracking-widest text-rich hover:bg-beige transition"
            >
              Sign In
            </Link>
            <Link to="/" className="inline-block min-h-10 pt-3 text-xs text-muted hover:text-gold">
              ← Back to site
            </Link>
          </div>
        )}
        {status === 'error' && (
          <div className="mt-6 space-y-3">
            <Link
              to="/signin"
              className="inline-block min-h-11 w-full bg-char py-3 text-xs uppercase tracking-widest text-ivory hover:bg-dark transition"
            >
              Request new verification link
            </Link>
            <Link to="/" className="inline-block min-h-10 pt-3 text-xs text-muted hover:text-gold">
              ← Back to site
            </Link>
          </div>
        )}
        {authLoading && <p className="mt-4 text-xs text-muted">Checking session…</p>}
      </div>
    </main>
  )
}