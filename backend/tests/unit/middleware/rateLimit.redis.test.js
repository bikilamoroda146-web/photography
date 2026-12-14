import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockClient } = vi.hoisted(() => {
  const listeners = { ready: [], error: [] }
  const client = {
    status: 'wait',
    connect: vi.fn(),
    quit: vi.fn(),
    disconnect: vi.fn(),
    on: vi.fn((event, cb) => { (listeners[event] ||= []).push(cb) }),
    off: vi.fn((event, cb) => { listeners[event] = (listeners[event] || []).filter((fn) => fn !== cb) }),
    once: vi.fn((event, cb) => { const wrapped = (...args) => { client.off(event, wrapped); cb(...args) }; (listeners[event] ||= []).push(wrapped) }),
    emit: (event, ...args) => { (listeners[event] || []).slice().forEach((fn) => fn(...args)) },
    call: vi.fn(),
  }
  return { mockClient: client }
})

vi.mock('ioredis', () => ({
  default: function Redis() { return mockClient },
}))

vi.mock('../../../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'production',
    REDIS_URL: 'redis://localhost:6379',
  },
}))

import { connectRateLimitRedis, closeRateLimitRedis } from '../../../src/middleware/rateLimit.js'

describe('rateLimit Redis lifecycle (production)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockClient.status = 'wait'
    mockClient.connect.mockResolvedValue(undefined)
    mockClient.quit.mockResolvedValue('OK')
  })

  it('connects once on first call', async () => {
    await connectRateLimitRedis()
    expect(mockClient.connect).toHaveBeenCalledTimes(1)
  })

  it('does not connect again when already ready', async () => {
    mockClient.status = 'ready'
    await connectRateLimitRedis()
    expect(mockClient.connect).not.toHaveBeenCalled()
  })

  it('does not call connect when already connecting; resolves on ready', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'connecting'
    const promise = mod.connectRateLimitRedis()
    expect(mockClient.connect).not.toHaveBeenCalled()
    // simulate transition to ready
    mockClient.status = 'ready'
    mockClient.emit('ready')
    await expect(promise).resolves.toBeUndefined()
  })

  it('does not call connect when reconnecting; resolves on ready', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'reconnecting'
    const promise = mod.connectRateLimitRedis()
    expect(mockClient.connect).not.toHaveBeenCalled()
    mockClient.status = 'ready'
    mockClient.emit('ready')
    await expect(promise).resolves.toBeUndefined()
  })

  it('does not call connect in connect state; resolves on ready', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'connect'
    const promise = mod.connectRateLimitRedis()
    expect(mockClient.connect).not.toHaveBeenCalled()
    mockClient.status = 'ready'
    mockClient.emit('ready')
    await expect(promise).resolves.toBeUndefined()
  })

  it('propagates errors while connecting', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'connecting'
    const promise = mod.connectRateLimitRedis()
    mockClient.emit('error', new Error('boom'))
    await expect(promise).rejects.toThrow('boom')
  })

  it('ignores temporary errors while reconnecting and resolves on ready', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'reconnecting'
    const promise = mod.connectRateLimitRedis()
    mockClient.emit('error', new Error('temporary'))
    mockClient.status = 'ready'
    mockClient.emit('ready')
    await expect(promise).resolves.toBeUndefined()
  })

  it('rejects and cleans up listeners on terminal end event', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'reconnecting'
    const promise = mod.connectRateLimitRedis()
    mockClient.emit('end')
    await expect(promise).rejects.toThrow('Redis connection ended.')
    expect(mockClient.off).toHaveBeenCalledWith('ready', expect.any(Function))
    expect(mockClient.off).toHaveBeenCalledWith('end', expect.any(Function))
    expect(mockClient.off).toHaveBeenCalledWith('error', expect.any(Function))
  })

  it('times out and cleans up listeners if Redis never becomes ready', async () => {
    vi.useFakeTimers()
    try {
      vi.resetModules()
      const mod = await import('../../../src/middleware/rateLimit.js')
      mockClient.status = 'connecting'
      const promise = mod.connectRateLimitRedis()
      vi.advanceTimersByTime(15000)
      await expect(promise).rejects.toThrow('Redis connection timed out.')
      expect(mockClient.off).toHaveBeenCalledWith('ready', expect.any(Function))
      expect(mockClient.off).toHaveBeenCalledWith('end', expect.any(Function))
      expect(mockClient.off).toHaveBeenCalledWith('error', expect.any(Function))
    } finally {
      vi.useRealTimers()
    }
  })
  it('prevents duplicate concurrent connection attempts', async () => {
    let resolveConnect
    mockClient.status = 'wait'
    mockClient.connect.mockImplementation(
      () => new Promise((resolve) => { resolveConnect = resolve })
    )

    const mod = await import('../../../src/middleware/rateLimit.js')
    const first = mod.connectRateLimitRedis()
    const second = mod.connectRateLimitRedis()

    expect(mockClient.connect).toHaveBeenCalledTimes(1)

    resolveConnect()
    await Promise.all([first, second])
  })

  it('propagates connection failures', async () => {
    mockClient.connect.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(connectRateLimitRedis()).rejects.toThrow('ECONNREFUSED')
  })

  it('allows retry after a failed connection', async () => {
    mockClient.connect
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(undefined)

    await expect(connectRateLimitRedis()).rejects.toThrow('ECONNREFUSED')
    await expect(connectRateLimitRedis()).resolves.toBeUndefined()
    expect(mockClient.connect).toHaveBeenCalledTimes(2)
  })

  it('quits cleanly on close', async () => {
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'ready'
    await mod.closeRateLimitRedis()
    expect(mockClient.quit).toHaveBeenCalledTimes(1)
  })

  it('does not quit an already-ended client', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'end'
    await mod.closeRateLimitRedis()
    expect(mockClient.quit).not.toHaveBeenCalled()
  })

  it('falls back to disconnect if quit throws', async () => {
    vi.resetModules()
    const mod = await import('../../../src/middleware/rateLimit.js')
    mockClient.status = 'ready'
    mockClient.quit.mockRejectedValueOnce(new Error('quit failed'))
    await mod.closeRateLimitRedis()
    expect(mockClient.disconnect).toHaveBeenCalledTimes(1)
  })
})
