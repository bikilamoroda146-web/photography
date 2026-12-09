import { z } from 'zod'

const originList = z
  .string()
  .refine((v) => v.split(',').every((o) => o.trim() !== '*' && /^https?:\/\/[^/\s]+$/.test(o.trim())), {
    message: 'CORS_ORIGINS must be comma-separated exact origins without wildcards',
  })

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().default(5000),
    DATABASE_URL: z.string().min(1),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    REDIS_URL: z.string().optional(),
    SESSION_TTL_HOURS: z.coerce.number().min(1).max(720).default(168),
    CSRF_SECRET: z.string().min(32).optional(),
    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM_EMAIL: z.string().email().optional(),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    COOKIE_NAME: z.string().default('session_token'),
    CSRF_COOKIE_NAME: z.string().default('csrf_token'),
    CSRF_HEADER_NAME: z.string().default('x-csrf-token'),
    COOKIE_SECURE: z.string().default('false').transform((v) => v === 'true'),
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    CORS_ORIGINS: originList.default('http://localhost:5173'),
  })
  .refine((d) => (d.NODE_ENV !== 'production') || !!d.CSRF_SECRET, { message: 'CSRF_SECRET required in production' })
  .refine((d) => (d.NODE_ENV !== 'production') || !!d.REDIS_URL, { message: 'REDIS_URL required in production' })
  .refine((d) => !(d.COOKIE_SAMESITE === 'none') || d.COOKIE_SECURE === true, {
    message: 'COOKIE_SECURE must be true when COOKIE_SAMESITE is none',
  })
  .refine((d) => (d.RESEND_API_KEY && d.RESEND_FROM_EMAIL) || (!d.RESEND_API_KEY && !d.RESEND_FROM_EMAIL), {
    message: 'RESEND_API_KEY and RESEND_FROM_EMAIL must both be provided or both absent',
  })

export const env = envSchema.parse(process.env)
