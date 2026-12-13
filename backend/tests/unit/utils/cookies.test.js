import { describe, it, expect } from 'vitest'
import { parseCookies } from '../../../src/utils/cookies.js'

describe('cookies.js - parseCookies', () => {
  it('parses normal cookies', () => {
    const header = 'session_token=abc123; csrf_token=xyz789'
    const cookies = parseCookies(header)
    expect(cookies).toEqual({
      session_token: 'abc123',
      csrf_token: 'xyz789',
    })
  })

  it('handles missing header', () => {
    const cookies = parseCookies(null)
    expect(cookies).toEqual({})
    const cookies2 = parseCookies(undefined)
    expect(cookies2).toEqual({})
    const cookies3 = parseCookies('')
    expect(cookies3).toEqual({})
  })

  it('handles URL-encoded values', () => {
    const header = 'token=hello%20world%21'
    const cookies = parseCookies(header)
    expect(cookies.token).toBe('hello world!')
  })

  it('handles malformed cookie parts (no =)', () => {
    const header = 'valid=value; malformed; another=good'
    const cookies = parseCookies(header)
    expect(cookies).toEqual({
      valid: 'value',
      another: 'good',
    })
  })

  it('handles extra whitespace', () => {
    const header = '  key1 = value1 ; key2 = value2  '
    const cookies = parseCookies(header)
    expect(cookies).toEqual({
      key1: 'value1',
      key2: 'value2',
    })
  })

  it('handles cookies with special characters in value', () => {
    const header = 'token=abc.def.ghi; other=value%3Dwith%3Dequals'
    const cookies = parseCookies(header)
    expect(cookies.token).toBe('abc.def.ghi')
    expect(cookies.other).toBe('value=with=equals')
  })

  it('handles duplicate keys (last wins)', () => {
    const header = 'token=first; token=second'
    const cookies = parseCookies(header)
    expect(cookies.token).toBe('second')
  })
})