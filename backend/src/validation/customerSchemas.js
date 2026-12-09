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
