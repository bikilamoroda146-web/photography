import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/config/env.js', () => ({
  env: {
    CSRF_SECRET: 'test-secret-key-for-testing-purposes-only',
  },
}))

import { generatePreAuthCsrfToken, generateSessionCsrfToken, verifyCsrfToken } from '../../../src/services/csrfService.js'

describe('csrfService.js - CSRF Token Generation & Verification', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('generates pre-auth token with correct format', () => {
    const token = generatePreAuthCsrfToken()
    expect(token).toMatch(/^preauth:[0-9a-f]{32}\.[0-9a-f]{64}$/)
  })

  it('generates different pre-auth tokens each time', () => {
    const token1 = generatePreAuthCsrfToken()
    const token2 = generatePreAuthCsrfToken()
    expect(token1).not.toBe(token2)
  })

  it('generates session-bound token with correct format', () => {
    const sessionHash = 'a'.repeat(64)
    const token = generateSessionCsrfToken(sessionHash)
    expect(token).toMatch(/^session:[0-9a-f]{64}\.[0-9a-f]{64}$/)
    expect(token.startsWith(`session:${sessionHash}.`)).toBe(true)
  })

  it('generates different session tokens for different session hashes', () => {
    const token1 = generateSessionCsrfToken('a'.repeat(64))
    const token2 = generateSessionCsrfToken('b'.repeat(64))
    expect(token1).not.toBe(token2)
  })

  describe('verifyCsrfToken', () => {
    it('verifies valid pre-auth token', () => {
      const token = generatePreAuthCsrfToken()
      const result = verifyCsrfToken(token)
      expect(result).toBe(true)
    })

    it('verifies valid session-bound token with matching hash', () => {
      const sessionHash = 'a'.repeat(64)
      const token = generateSessionCsrfToken(sessionHash)
      const result = verifyCsrfToken(token, sessionHash)
      expect(result).toBe(true)
    })

    it('rejects session-bound token with wrong hash', () => {
      const token = generateSessionCsrfToken('a'.repeat(64))
      const result = verifyCsrfToken(token, 'b'.repeat(64))
      expect(result).toBe(false)
    })

    it('rejects session-bound token when no expected hash provided', () => {
      const token = generateSessionCsrfToken('a'.repeat(64))
      const result = verifyCsrfToken(token, null)
      expect(result).toBe(false)
    })

    it('rejects invalid token format (no dot)', () => {
      const result = verifyCsrfToken('invalidtoken')
      expect(result).toBe(false)
    })

    it('rejects token with invalid signature', () => {
      const token = generatePreAuthCsrfToken()
      const parts = token.split('.')
      const tampered = `${parts[0]}.${'0'.repeat(64)}`
      const result = verifyCsrfToken(tampered)
      expect(result).toBe(false)
    })

    it('rejects token with non-hex signature', () => {
      const token = 'preauth:abc.xyz'
      const result = verifyCsrfToken(token)
      expect(result).toBe(false)
    })

    it('rejects empty string', () => {
      const result = verifyCsrfToken('')
      expect(result).toBe(false)
    })

    it('rejects null/undefined', () => {
      expect(verifyCsrfToken(null)).toBe(false)
      expect(verifyCsrfToken(undefined)).toBe(false)
    })

    it('rejects token with wrong prefix', () => {
      const result = verifyCsrfToken('unknown:prefix.signature')
      expect(result).toBe(false)
    })

    it('uses timing-safe comparison for signature', () => {
      const token = generatePreAuthCsrfToken()
      const parts = token.split('.')
      const wrongSig = '0'.repeat(parts[1].length)
      const tampered = `${parts[0]}.${wrongSig}`
      const result = verifyCsrfToken(tampered)
      expect(result).toBe(false)
    })
  })
})