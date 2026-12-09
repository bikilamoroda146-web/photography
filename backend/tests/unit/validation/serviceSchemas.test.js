import { describe, it, expect } from 'vitest'
import {
  createServiceSchema,
  updateServiceDetailsSchema,
  updateServiceActiveSchema,
} from '../../../src/validation/serviceSchemas.js'

describe('serviceSchemas.js - Validation', () => {
  describe('createServiceSchema', () => {
    it('accepts valid FIXED pricing service data', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        currency: 'ETB',
        active: true,
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid CUSTOM pricing service data', () => {
      const result = createServiceSchema.safeParse({
        name: 'Custom Project',
        description: 'Custom pricing based on scope.',
        pricingType: 'CUSTOM',
        currency: 'ETB',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.active).toBe(true)
        expect(result.data.currency).toBe('ETB')
      }
    })

    it('defaults active to true when not provided', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.active).toBe(true)
      }
    })

    it('defaults currency to ETB when not provided', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.currency).toBe('ETB')
      }
    })

    it('accepts optional imageMediaId', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        imageMediaId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      })
      expect(result.success).toBe(true)
    })

    it('trims name and description whitespace', () => {
      const result = createServiceSchema.safeParse({
        name: '  Portrait Photography  ',
        description: '  Professional portrait sessions.  ',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.name).toBe('Portrait Photography')
        expect(result.data.description).toBe('Professional portrait sessions.')
      }
    })

    it('rejects empty name', () => {
      const result = createServiceSchema.safeParse({
        name: '',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects name longer than 255 characters', () => {
      const result = createServiceSchema.safeParse({
        name: 'a'.repeat(256),
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects empty description', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: '',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects description longer than 2000 characters', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'a'.repeat(2001),
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid pricingType', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'INVALID',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects missing fixedPrice for FIXED pricingType', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
      })
      expect(result.success).toBe(false)
    })

    it('rejects fixedPrice provided for CUSTOM pricingType', () => {
      const result = createServiceSchema.safeParse({
        name: 'Custom Project',
        description: 'Custom pricing based on scope.',
        pricingType: 'CUSTOM',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects negative fixedPrice', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '-100.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects zero fixedPrice', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '0.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid fixedPrice format (more than 2 decimals)', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.123',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid imageMediaId format', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        imageMediaId: 'not-a-uuid',
      })
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = createServiceSchema.safeParse({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        createdAt: '2026-01-01T00:00:00Z',
      })
      expect(result.success).toBe(false)
    })
  })

  describe('updateServiceDetailsSchema', () => {
    it('accepts valid name update', () => {
      const result = updateServiceDetailsSchema.safeParse({
        name: 'Updated Service Name',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid description update', () => {
      const result = updateServiceDetailsSchema.safeParse({
        description: 'Updated description.',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid pricingType update to FIXED with fixedPrice', () => {
      const result = updateServiceDetailsSchema.safeParse({
        pricingType: 'FIXED',
        fixedPrice: '2000.00',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid pricingType update to CUSTOM without fixedPrice', () => {
      const result = updateServiceDetailsSchema.safeParse({
        pricingType: 'CUSTOM',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid fixedPrice update', () => {
      const result = updateServiceDetailsSchema.safeParse({
        fixedPrice: '2500.00',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid currency update', () => {
      const result = updateServiceDetailsSchema.safeParse({
        currency: 'USD',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid imageMediaId update', () => {
      const result = updateServiceDetailsSchema.safeParse({
        imageMediaId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      })
      expect(result.success).toBe(true)
    })

    it('accepts multiple field updates', () => {
      const result = updateServiceDetailsSchema.safeParse({
        name: 'Updated Name',
        description: 'Updated description.',
        pricingType: 'FIXED',
        fixedPrice: '3000.00',
      })
      expect(result.success).toBe(true)
    })

    it('rejects empty update object', () => {
      const result = updateServiceDetailsSchema.safeParse({})
      expect(result.success).toBe(false)
    })

    it('rejects invalid pricingType', () => {
      const result = updateServiceDetailsSchema.safeParse({
        pricingType: 'INVALID',
      })
      expect(result.success).toBe(false)
    })

    it('rejects FIXED pricingType without fixedPrice', () => {
      const result = updateServiceDetailsSchema.safeParse({
        pricingType: 'FIXED',
      })
      expect(result.success).toBe(false)
    })

    it('rejects CUSTOM pricingType with fixedPrice', () => {
      const result = updateServiceDetailsSchema.safeParse({
        pricingType: 'CUSTOM',
        fixedPrice: '1500.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects negative fixedPrice', () => {
      const result = updateServiceDetailsSchema.safeParse({
        fixedPrice: '-100.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects zero fixedPrice', () => {
      const result = updateServiceDetailsSchema.safeParse({
        fixedPrice: '0.00',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid fixedPrice format (more than 2 decimals)', () => {
      const result = updateServiceDetailsSchema.safeParse({
        fixedPrice: '1500.123',
      })
      expect(result.success).toBe(false)
    })

    it('rejects invalid imageMediaId format', () => {
      const result = updateServiceDetailsSchema.safeParse({
        imageMediaId: 'not-a-uuid',
      })
      expect(result.success).toBe(false)
    })

    it('rejects empty name', () => {
      const result = updateServiceDetailsSchema.safeParse({
        name: '',
      })
      expect(result.success).toBe(false)
    })

    it('rejects name longer than 255 characters', () => {
      const result = updateServiceDetailsSchema.safeParse({
        name: 'a'.repeat(256),
      })
      expect(result.success).toBe(false)
    })

    it('rejects empty description', () => {
      const result = updateServiceDetailsSchema.safeParse({
        description: '',
      })
      expect(result.success).toBe(false)
    })

    it('rejects description longer than 2000 characters', () => {
      const result = updateServiceDetailsSchema.safeParse({
        description: 'a'.repeat(2001),
      })
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = updateServiceDetailsSchema.safeParse({
        name: 'Updated Name',
        active: false,
      })
      expect(result.success).toBe(false)
    })
  })

  describe('updateServiceActiveSchema', () => {
    it('accepts active: true', () => {
      const result = updateServiceActiveSchema.safeParse({ active: true })
      expect(result.success).toBe(true)
    })

    it('accepts active: false', () => {
      const result = updateServiceActiveSchema.safeParse({ active: false })
      expect(result.success).toBe(true)
    })

    it('rejects missing active field', () => {
      const result = updateServiceActiveSchema.safeParse({})
      expect(result.success).toBe(false)
    })

    it('rejects non-boolean active', () => {
      const result = updateServiceActiveSchema.safeParse({ active: 'true' })
      expect(result.success).toBe(false)
    })

    it('rejects unexpected fields (strict mode)', () => {
      const result = updateServiceActiveSchema.safeParse({
        active: true,
        name: 'Updated Name',
      })
      expect(result.success).toBe(false)
    })
  })
})