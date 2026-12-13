import crypto from 'crypto'
import { prisma } from '../lib/prisma.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { sendVerificationEmail, sendPasswordResetEmail } from './emailService.js'
import { env } from '../config/env.js'
import { hashToken } from '../utils/crypto.js'
import { Prisma } from '@prisma/client'

export function generateVerificationToken() {
  return crypto.randomBytes(32).toString('hex')
}

export async function registerCustomer({ email, password, name }) {
  const normalized = email.trim().toLowerCase()
  const existing = await prisma.user.findFirst({ where: { email: normalized } })
  if (existing) {
    return { ok: true, message: 'If the email is eligible, a verification link has been sent.' }
  }
  const passwordHash = await hashPassword(password)
  const token = generateVerificationToken()
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

  let user
  try {
    await prisma.$transaction(async (tx) => {
      user = await tx.user.create({
        data: { email: normalized, passwordHash, role: 'CUSTOMER', emailVerifiedAt: null },
      })
      if (name) {
        await tx.customerProfile.create({
          data: { userId: user.id, name, phone: '' },
        })
      }
      await tx.emailVerificationToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      })
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { ok: true, message: 'If the email is eligible, a verification link has been sent.' }
    }
    throw error
  }

  await sendVerificationEmail(normalized, token)
  return { ok: true, message: 'If the email is eligible, a verification link has been sent.' }
}

export async function verifyEmailToken(token) {
  if (!token) return { ok: false }
  const tokenHash = hashToken(token)
  const now = new Date()

  try {
    return await prisma.$transaction(async (tx) => {
      const result = await tx.emailVerificationToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      })
      if (result.count !== 1) {
        throw new Error('INVALID_TOKEN')
      }
      const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash } })
      if (!record) {
        throw new Error('INVALID_TOKEN')
      }
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      })
      return { ok: true }
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_TOKEN') {
      return { ok: false }
    }
    throw error
  }
}

export async function resendVerificationEmail({ email }) {
  const normalized = email.trim().toLowerCase()
  const user = await prisma.user.findFirst({ where: { email: normalized } })
  if (!user || user.emailVerifiedAt) {
    return { ok: true }
  }
  const token = generateVerificationToken()
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    })
    await tx.emailVerificationToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    })
  })
  await sendVerificationEmail(normalized, token)
  return { ok: true }
}

export async function loginCustomer({ email, password }) {
  const normalized = email.trim().toLowerCase()
  const user = await prisma.user.findFirst({ where: { email: normalized } })
  if (!user) {
    return { ok: false, message: 'Invalid credentials' }
  }
  if (!user.emailVerifiedAt) {
    return { ok: false, message: 'Invalid credentials' }
  }
  const valid = await verifyPassword(user.passwordHash, password)
  if (!valid) {
    return { ok: false, message: 'Invalid credentials' }
  }
  const sessionToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(sessionToken)
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000)
  await prisma.session.create({
    data: { userId: user.id, tokenHash, expiresAt },
  })
  return { ok: true, sessionToken, user }
}

export async function logout(sessionTokenHash) {
  if (!sessionTokenHash) return { ok: true }
  await prisma.session.updateMany({
    where: { tokenHash: sessionTokenHash },
    data: { revokedAt: new Date() },
  })
  return { ok: true }
}

export function getSafeUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.customerProfile?.name ?? null,
    role: user.role,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  }
}

export async function forgotPassword({ email }) {
  const normalized = email.trim().toLowerCase()
  const user = await prisma.user.findFirst({ where: { email: normalized } })
  const genericMessage = 'If the email is eligible, a password reset link has been sent.'
  if (!user) {
    return { ok: true, message: genericMessage }
  }
  const token = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000)
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash, expiresAt },
  })
  await sendPasswordResetEmail(normalized, token)
  return { ok: true, message: genericMessage }
}

export async function resetPassword({ token, password }) {
  if (!token) return { ok: false, message: 'Invalid or expired token' }
  const tokenHash = hashToken(token)
  const now = new Date()

  try {
    return await prisma.$transaction(async (tx) => {
      const result = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      })
      if (result.count !== 1) {
        throw new Error('INVALID_TOKEN')
      }

      const record = await tx.passwordResetToken.findUnique({ where: { tokenHash } })
      if (!record) {
        throw new Error('INVALID_TOKEN')
      }

      const passwordHash = await hashPassword(password)
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      })
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      return { ok: true }
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_TOKEN') {
      return { ok: false, message: 'Invalid or expired token' }
    }
    throw error
  }
}
