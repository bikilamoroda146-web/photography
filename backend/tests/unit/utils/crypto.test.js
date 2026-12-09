import { describe, it, expect } from 'vitest'
import { hashToken } from '../../../src/utils/crypto.js'

describe('crypto.js - hashToken', () => {
  it('produces consistent SHA-256 hex output', () => {
    const token = 'test-token-123'
    const hash1 = hashToken(token)
    const hash2 = hashToken(token)
    expect(hash1).toBe(hash2)
    expect(hash1).toMatch(/^[0-9a-f]{64}$/)
  })

  it('produces different hashes for different inputs', () => {
    const hash1 = hashToken('token-a')
    const hash2 = hashToken('token-b')
    expect(hash1).not.toBe(hash2)
  })

  it('handles empty string', () => {
    const hash = hashToken('')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('handles unicode characters', () => {
    const hash = hashToken('🔐secure-token-测试')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })
})