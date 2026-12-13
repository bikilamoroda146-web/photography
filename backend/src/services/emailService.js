import { Resend } from 'resend'
import { env } from '../config/env.js'

let resendClient = null
if (env.RESEND_API_KEY && env.RESEND_FROM_EMAIL) {
  resendClient = new Resend(env.RESEND_API_KEY)
}

export function isEmailConfigured() {
  return !!resendClient && !!env.RESEND_FROM_EMAIL
}

export async function sendVerificationEmail(to, token) {
  if (!isEmailConfigured()) {
    return { sent: false, reason: 'email_not_configured' }
  }
  const { error } = await resendClient.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to,
    subject: 'Verify your email',
    html: `<p>Verify your email: <a href="${env.FRONTEND_URL}/verify-email?token=${token}">verify</a></p>`,
  })
  if (error) {
    return { sent: false, reason: 'delivery_failed' }
  }
  return { sent: true }
}

export async function sendPasswordResetEmail(to, token) {
  if (!isEmailConfigured()) {
    return { sent: false, reason: 'email_not_configured' }
  }
  const { error } = await resendClient.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to,
    subject: 'Reset your password',
    html: `<p>Reset your password: <a href="${env.FRONTEND_URL}/reset-password?token=${token}">reset</a></p>`,
  })
  if (error) {
    return { sent: false, reason: 'delivery_failed' }
  }
  return { sent: true }
}
