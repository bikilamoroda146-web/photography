import { describe, it, expect } from 'vitest'
import { hashPassword, verifyPassword } from '../../../src/utils/password.js'

describe('password.js - Argon2id', () => {
  it('hashes password using Argon2id', async () => {
    const password = 'secure-password-123'
    const hash = await hashPassword(password)
    expect(typeof hash).toBe('string')
    expect(hash.length).toBeGreaterThan(0)
    expect(hash).toMatch(/^\$argon2id\$/)
  })

  it('produces different hashes for same password (salt)', async () => {
    const password = 'secure-password-123'
    const hash1 = await hashPassword(password)
    const hash2 = await hashPassword(password)
    expect(hash1).not.toBe(hash2)
  })

  it('verifies correct password', async () => {
    const password = 'secure-password-123'
    const hash = await hashPassword(password)
    const valid = await verifyPassword(hash, password)
    expect(valid).toBe(true)
  })

  it('rejects incorrect password', async () => {
    const password = 'secure-password-123'
    const hash = await hashPassword(password)
    const valid = await verifyPassword(hash, 'wrong-password')
    expect(valid).toBe(false)
  })

  it('rejects empty password against hash', async () => {
    const password = 'secure-password-123'
    const hash = await hashPassword(password)
    const valid = await verifyPassword(hash, '')
    expect(valid).toBe(false)
  })

  it('handles unicode passwords', async () => {
    const password = 'pässwörd-测试-🔐'
    const hash = await hashPassword(password)
    const valid = await verifyPassword(hash, password)
    expect(valid).toBe(true)
  })

  it('handles long passwords (up to 128 chars)', async () => {
    const password = 'a'.repeat(128)
    const hash = await hashPassword(password)
    const valid = await verifyPassword(hash, password)
    expect(valid).toBe(true)
  })
})