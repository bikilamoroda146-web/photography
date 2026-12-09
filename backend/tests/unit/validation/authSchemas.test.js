import { describe, it, expect } from 'vitest'
import {
  registerSchema,
  loginSchema,
  passwordResetRequestSchema,
  passwordResetConfirmSchema,
} from '../../../src/validation/authSchemas.js'

describe('authSchemas.js - Validation', () => {
  describe('registerSchema', () => {
    it('accepts valid registration data', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'secure-password-123',
        name: 'John Doe',
      })
      expect(result.success).toBe(true)
    })

    it('accepts registration without optional name', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'secure-password-123',
      })
      expect(result.success).toBe(true)
    })

    it('normalizes email to lowercase', () => {
      const result = registerSchema.safeParse({
        email: 'USER@EXAMPLE.COM',
        password: 'secure-password-123',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.email).toBe('user@example.com')
      }
    })

    it('trims email whitespace', () => {
      const result = registerSchema.safeParse({
        email: '  user@example.com  ',
        password: 'secure-password-123',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.email).toBe('user@example.com')
      }
    })

    it('rejects invalid email format', () => {
      const result = registerSchema.safeParse({
        email: 'not-an-email',
        password: 'secure-password-123',
      })
      expect(result.success).toBe(false)
    })

    it('rejects password shorter than 12 characters', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'short',
      })
      expect(result.success).toBe(false)
    })

    it('accepts password of exactly 12 characters', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: '123456789012',
      })
      expect(result.success).toBe(true)
    })

    it('rejects password longer than 128 characters', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'a'.repeat(129),
      })
      expect(result.success).toBe(false)
    })

    it('accepts password of exactly 128 characters', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'a'.repeat(128),
      })
      expect(result.success).toBe(true)
    })

    it('rejects name longer than 100 characters', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'secure-password-123',
        name: 'a'.repeat(101),
      })
      expect(result.success).toBe(false)
    })

    it('trims name whitespace', () => {
      const result = registerSchema.safeParse({
        email: 'user@example.com',
        password: 'secure-password-123',
        name: '  John Doe  ',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.name).toBe('John Doe')
      }
    })
  })

  describe('loginSchema', () => {
    it('accepts valid login data', () => {
      const result = loginSchema.safeParse({
        email: 'user@example.com',
        password: 'any-password',
      })
      expect(result.success).toBe(true)
    })

    it('normalizes email to lowercase', () => {
      const result = loginSchema.safeParse({
        email: 'USER@EXAMPLE.COM',
        password: 'any-password',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.email).toBe('user@example.com')
      }
    })

    it('rejects invalid email', () => {
      const result = loginSchema.safeParse({
        email: 'not-an-email',
        password: 'any-password',
      })
      expect(result.success).toBe(false)
    })

    it('rejects empty password', () => {
      const result = loginSchema.safeParse({
        email: 'user@example.com',
        password: '',
      })
      expect(result.success).toBe(false)
    })

    it('accepts password up to 128 characters', () => {
      const result = loginSchema.safeParse({
        email: 'user@example.com',
        password: 'a'.repeat(128),
      })
      expect(result.success).toBe(true)
    })

    it('rejects password longer than 128 characters', () => {
      const result = loginSchema.safeParse({
        email: 'user@example.com',
        password: 'a'.repeat(129),
      })
      expect(result.success).toBe(false)
    })
  })

  describe('passwordResetRequestSchema', () => {
    it('accepts valid email', () => {
      const result = passwordResetRequestSchema.safeParse({
        email: 'user@example.com',
      })
      expect(result.success).toBe(true)
    })

    it('normalizes email', () => {
      const result = passwordResetRequestSchema.safeParse({
        email: '  USER@EXAMPLE.COM  ',
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.email).toBe('user@example.com')
      }
    })

    it('rejects invalid email', () => {
      const result = passwordResetRequestSchema.safeParse({
        email: 'not-an-email',
      })
      expect(result.success).toBe(false)
    })
  })

  describe('passwordResetConfirmSchema', () => {
    it('accepts valid token and password', () => {
      const result = passwordResetConfirmSchema.safeParse({
        token: 'abc123',
        password: 'secure-password-123',
      })
      expect(result.success).toBe(true)
    })

    it('rejects empty token', () => {
      const result = passwordResetConfirmSchema.safeParse({
        token: '',
        password: 'secure-password-123',
      })
      expect(result.success).toBe(false)
    })

    it('rejects password shorter than 12 characters', () => {
      const result = passwordResetConfirmSchema.safeParse({
        token: 'abc123',
        password: 'short',
      })
      expect(result.success).toBe(false)
    })

    it('rejects password longer than 128 characters', () => {
      const result = passwordResetConfirmSchema.safeParse({
        token: 'abc123',
        password: 'a'.repeat(129),
      })
      expect(result.success).toBe(false)
    })
  })
})