import { z } from 'zod'

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    phone: z.string().trim().max(50).optional().nullable(),
  })
  .strict()

export const settingsUpdateSchema = z
  .object({
    emailNotifications: z.boolean().optional(),
    smsNotifications: z.boolean().optional(),
  })
  .strict()

export const adminCustomersQuerySchema = z
  .object({
    search: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((value) => (value ? value : undefined)),
    sort: z.enum(['name', 'recent', 'bookings']).default('name'),
    page: z.coerce.number().int().min(1).max(1000000).default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .default(25)
      .transform((value) => Math.min(value, 100)),
  })
  .strict()
