import { z } from 'zod'

const emailSchema = z.string().trim().toLowerCase().email()

const passwordSchema = z.string().min(12).max(128)

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(100).optional(),
})

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
})

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
})

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
})
