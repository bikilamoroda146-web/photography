import { describe, it, expect } from 'vitest'
import {
  createBookingSchema,
  customerUpdateBookingDetailsSchema,
  adminUpdateBookingStatusSchema,
  adminUpdateBookingDetailsSchema,
} from '../../../src/validation/bookingSchemas.js'

describe('bookingSchemas.js - Validation', () => {
  describe('createBookingSchema', () => {
    it('accepts valid booking creation data', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        serviceDescription: 'A natural-light portrait session.',
        preferredDate: '2026-12-15',
        preferredTime: '14:30',
        eventAddress: '123 Main Street',
        eventLocation: 'Studio A',
        guestCount: 2,
        specialRequests: 'Please use natural lighting.',
        currency: 'ETB',
      })
      expect(result.success).toBe(true)
    })

    it('accepts minimal valid booking data', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.currency).toBe('ETB')
      }
    })

    it('defaults currency to ETB when not provided', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Wedding Photography',
        preferredDate: '2026-12-20',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.currency).toBe('ETB')
      }
    })

    it('trims serviceName whitespace', () => {
      const result = createBookingSchema.safeParse({
        serviceName: '  Portrait Photography  ',
        preferredDate: '2026-12-15',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.serviceName).toBe('Portrait Photography')
      }
    })

    it('rejects empty serviceName', () => {
      const result = createBookingSchema.safeParse({
        serviceName: '',
        preferredDate: '2026-12-15',
      })
      expect(result.success).toBe(false)
    })

    it('rejects serviceName longer than 255 characters', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'a'.repeat(256),
        preferredDate: '2026-12-15',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid preferredDate format', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '15-12-2026',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid preferredDate value', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-02-30',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid preferredTime format', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
        preferredTime: '25:00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects guestCount less than 1', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
        guestCount: 0,
      })
      expect(result.success).toBe(false)
    })

    it('rejects guestCount greater than 50', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
        guestCount: 51,
      })
      expect(result.success).toBe(false)
    })

    it('rejects guestCount that is not an integer', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
        guestCount: 2.5,
      })
      expect(result.success).toBe(false)
    })

    it('rejects specialRequests longer than 2000 characters', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
        specialRequests: 'a'.repeat(2001),
      })
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = createBookingSchema.safeParse({
        serviceName: 'Portrait Photography',
        preferredDate: '2026-12-15',
        customerUserId: 'user-123',
        agreedPrice: 100,
      })
      expect(result.success).toBe(false)
    })
  })

  describe('customerUpdateBookingDetailsSchema', () => {
    it('accepts valid customer detail update data', () => {
      const result = customerUpdateBookingDetailsSchema.safeParse({
        preferredDate: '2026-12-15',
        preferredTime: '14:30',
        eventAddress: '123 Main Street',
        eventLocation: 'Studio A',
        specialRequests: 'Natural lighting please.',
      })
      expect(result.success).toBe(true)
    })

    it('accepts empty update object', () => {
      const result = customerUpdateBookingDetailsSchema.safeParse({})
      expect(result.success).toBe(true)
    })

    it('accepts partial updates', () => {
      const result = customerUpdateBookingDetailsSchema.safeParse({
        preferredDate: '2026-12-15',
      })
      expect(result.success).toBe(true)
    })

    it('rejects invalid preferredDate format', () => {
      const result = customerUpdateBookingDetailsSchema.safeParse({
        preferredDate: '15-12-2026',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid preferredTime format', () => {
      const result = customerUpdateBookingDetailsSchema.safeParse({
        preferredTime: '25:00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = customerUpdateBookingDetailsSchema.safeParse({
        preferredDate: '2026-12-15',
        status: 'CONFIRMED',
      })
      expect(result.success).toBe(false)
    })
  })

  describe('adminUpdateBookingStatusSchema', () => {
    it('accepts PENDING status', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({ status: 'PENDING' })
      expect(result.success).toBe(true)
    })

    it('accepts CONFIRMED status', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({ status: 'CONFIRMED' })
      expect(result.success).toBe(true)
    })

    it('accepts REJECTED status', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({ status: 'REJECTED' })
      expect(result.success).toBe(true)
    })

    it('accepts CANCELLED status', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({ status: 'CANCELLED' })
      expect(result.success).toBe(true)
    })

    it('accepts COMPLETED status', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({ status: 'COMPLETED' })
      expect(result.success).toBe(true)
    })

    it('rejects invalid status value', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({ status: 'UNKNOWN' })
      expect(result.success).toBe(false)
    })

    it('rejects missing status field', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({})
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = adminUpdateBookingStatusSchema.safeParse({
        status: 'CONFIRMED',
        customerUserId: 'user-123',
      })
      expect(result.success).toBe(false)
    })
  })

  describe('adminUpdateBookingDetailsSchema', () => {
    it('accepts valid admin detail update data', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        preferredDate: '2026-12-15',
        preferredTime: '14:30',
        eventAddress: '123 Main Street',
        eventLocation: 'Studio A',
        guestCount: 4,
        specialRequests: 'Natural lighting please.',
      })
      expect(result.success).toBe(true)
    })

    it('accepts empty update object', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({})
      expect(result.success).toBe(true)
    })

    it('accepts partial updates', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        guestCount: 3,
      })
      expect(result.success).toBe(true)
    })

    it('rejects invalid preferredDate format', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        preferredDate: '15-12-2026',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid preferredTime format', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        preferredTime: '25:00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects guestCount less than 1', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        guestCount: 0,
      })
      expect(result.success).toBe(false)
    })

    it('rejects guestCount greater than 50', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        guestCount: 51,
      })
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = adminUpdateBookingDetailsSchema.safeParse({
        preferredDate: '2026-12-15',
        customerUserId: 'user-123',
      })
      expect(result.success).toBe(false)
    })
  })
})
