import { z } from 'zod'

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid session date (YYYY-MM-DD).')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, {
    message: 'Enter a valid session date.',
  })

const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid time (HH:mm).')

const bookingStatusEnum = z.enum([
  'PENDING',
  'CONFIRMED',
  'REJECTED',
  'CANCELLED',
  'COMPLETED',
])

export const createBookingSchema = z
  .object({
    serviceName: z.string().trim().min(1).max(255),
    serviceDescription: z.string().trim().max(1000).optional(),
    preferredDate: dateSchema,
    preferredTime: timeSchema.optional(),
    eventAddress: z.string().trim().max(500).optional(),
    eventLocation: z.string().trim().max(500).optional(),
    guestCount: z.number().int().min(1).max(50).optional(),
    specialRequests: z.string().trim().max(2000).optional(),
    currency: z.string().trim().min(1).max(10).optional().default('ETB'),
  })
  .strict()

export const customerUpdateBookingDetailsSchema = z
  .object({
    preferredDate: dateSchema.optional(),
    preferredTime: timeSchema.optional(),
    eventAddress: z.string().trim().max(500).optional(),
    eventLocation: z.string().trim().max(500).optional(),
    specialRequests: z.string().trim().max(2000).optional(),
  })
  .strict()

export const adminUpdateBookingStatusSchema = z
  .object({
    status: bookingStatusEnum,
  })
  .strict()

export const adminUpdateBookingDetailsSchema = z
  .object({
    preferredDate: dateSchema.optional(),
    preferredTime: timeSchema.optional(),
    eventAddress: z.string().trim().max(500).optional(),
    eventLocation: z.string().trim().max(500).optional(),
    guestCount: z.number().int().min(1).max(50).optional(),
    specialRequests: z.string().trim().max(2000).optional(),
  })
  .strict()
