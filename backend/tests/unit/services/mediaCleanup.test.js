import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  mockPrisma: {
    mediaCleanup: {
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
  mockDeleteImage: vi.fn(),
}))

vi.mock('../../../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 5000,
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    FRONTEND_URL: 'http://localhost:5173',
    REDIS_URL: 'redis://localhost:6379',
    SESSION_TTL_HOURS: 168,
    CSRF_SECRET: 'test-csrf-secret-minimum-32-chars-long',
    RESEND_API_KEY: 'test-resend-key',
    RESEND_FROM_EMAIL: 'test@example.com',
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-api-key',
    CLOUDINARY_API_SECRET: 'test-api-secret',
    COOKIE_NAME: 'session_token',
    CSRF_COOKIE_NAME: 'csrf_token',
    CSRF_HEADER_NAME: 'x-csrf-token',
    COOKIE_SECURE: false,
    COOKIE_SAMESITE: 'lax',
    CORS_ORIGINS: 'http://localhost:5173',
  },
}))

vi.mock('../../../src/config/cloudinary.js', () => ({
  cloudinary: { uploader: { destroy: vi.fn().mockResolvedValue({ result: 'ok' }) } },
  isCloudinaryConfigured: vi.fn().mockReturnValue(true),
}))

vi.mock('../../../src/lib/prisma.js', () => ({ prisma: mocks.mockPrisma }))
vi.mock('../../../src/services/cloudinaryService.js', () => ({ 
  deleteImage: mocks.mockDeleteImage,
  ALLOWED_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  MAX_FILE_SIZE: 5 * 1024 * 1024,
}))

import { prisma } from '../../../src/lib/prisma.js'
import { deleteImage } from '../../../src/services/cloudinaryService.js'
import { claimNextJob, processSingleCleanup, processCleanupQueue, startCleanupWorker, stopCleanupWorker } from '../../../src/jobs/mediaCleanup.js'

const mockJob = {
  id: 'cleanup-1', mediaId: 'media-1', publicId: 'test-public-id',
  status: 'PENDING', retryCount: 0, lastError: null,
  leaseUntil: null, ownershipToken: null,
  createdAt: new Date(), updatedAt: new Date(), nextRetryAt: new Date(),
}

describe('mediaCleanup.js core functions', () => {
  beforeEach(() => vi.resetAllMocks())

  it('claimNextJob claims a PENDING job via a single atomic update', async () => {
    const claimedRow = {
      ...mockJob, status: 'IN_PROGRESS', leaseUntil: new Date(Date.now() + 300_000), ownershipToken: 'token-123'
    }
    prisma.$queryRaw.mockResolvedValue([claimedRow])
    const before = Date.now()
    const result = await claimNextJob()
    const after = Date.now()
    expect(result).toBeDefined()
    expect(result.status).toBe('IN_PROGRESS')
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1)
    expect(prisma.mediaCleanup.findFirst).not.toHaveBeenCalled()
    const [template, ...values] = prisma.$queryRaw.mock.calls[0]
    const sql = template.join('?')
    expect(sql).toContain('FOR UPDATE SKIP LOCKED')
    expect(sql).toContain('RETURNING')
    expect(sql).toContain("'IN_PROGRESS'")
    expect(sql).toContain('"leaseUntil" <')
    const leaseValue = values.find(v => v instanceof Date && v.getTime() >= before + 300_000 - 1000 && v.getTime() <= after + 300_000 + 1000)
    expect(leaseValue).toBeDefined()
    const tokenValue = values.find(v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))
    expect(tokenValue).toBeDefined()
  })

  it('claimNextJob returns null when no eligible jobs', async () => {
    prisma.$queryRaw.mockResolvedValue([])
    prisma.mediaCleanup.findFirst.mockResolvedValue(null)
    const result = await claimNextJob()
    expect(result).toBeNull()
  })

  it('claimNextJob yields exactly one winner under concurrency', async () => {
    // Old implementation path: separate findFirst + update with no lock held
    // across the window, so every concurrent caller sees and "claims" the
    // same job. The mock update enforces nothing, mirroring that window.
    prisma.mediaCleanup.findFirst.mockResolvedValue(mockJob)
    prisma.mediaCleanup.update.mockResolvedValue({
      ...mockJob, status: 'IN_PROGRESS', leaseUntil: new Date(), ownershipToken: 'token-racy'
    })
    // Atomic path: simulated check-and-set that completes synchronously,
    // mirroring a single UPDATE ... SELECT ... FOR UPDATE SKIP LOCKED.
    let alreadyClaimed = false
    prisma.$queryRaw.mockImplementation(async (template, ...values) => {
      if (alreadyClaimed) return []
      alreadyClaimed = true
      const leaseValue = values.find(v => v instanceof Date && v.getTime() > Date.now() + 60_000)
      const tokenValue = values.find(v => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v))
      return [{ ...mockJob, status: 'IN_PROGRESS', leaseUntil: leaseValue ?? new Date(), ownershipToken: tokenValue ?? 'token-atomic' }]
    })

    const results = await Promise.all(Array.from({ length: 5 }, () => claimNextJob()))
    const winners = results.filter(Boolean)
    expect(winners).toHaveLength(1)
    expect(winners[0].id).toBe(mockJob.id)
  })

  it('claimNextJob propagates database errors instead of swallowing them as a lost race', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection terminated'))
    prisma.mediaCleanup.findFirst.mockResolvedValue(mockJob)
    prisma.mediaCleanup.update.mockRejectedValue(new Error('connection terminated'))
    await expect(claimNextJob()).rejects.toThrow('connection terminated')
  })

  it('processSingleCleanup completes on Cloudinary success', async () => {
    const job = { ...mockJob, status: 'IN_PROGRESS', ownershipToken: 'token-123' }
    deleteImage.mockResolvedValue({ result: 'ok' })
    prisma.mediaCleanup.update.mockResolvedValue({ ...job, status: 'COMPLETED' })
    await processSingleCleanup(job)
    expect(prisma.mediaCleanup.update).toHaveBeenCalled()
  })

  it('processSingleCleanup marks ASSET_NOT_FOUND', async () => {
    const job = { ...mockJob, status: 'IN_PROGRESS', ownershipToken: 'token-123' }
    deleteImage.mockResolvedValue({ result: 'not found' })
    prisma.mediaCleanup.update.mockResolvedValue({ ...job, status: 'ASSET_NOT_FOUND' })
    await processSingleCleanup(job)
    expect(prisma.mediaCleanup.update).toHaveBeenCalled()
    const call = prisma.mediaCleanup.update.mock.calls[0]
    expect(call[0].where.ownershipToken).toBe('token-123')
    expect(call[0].data.status).toBe('ASSET_NOT_FOUND')
  })

  function ownedJob(overrides = {}) {
    return { ...mockJob, status: 'IN_PROGRESS', ownershipToken: 'token-123', ...overrides }
  }

  async function captureFailureUpdate(job, error) {
    deleteImage.mockRejectedValue(error)
    prisma.mediaCleanup.update.mockResolvedValue({ ...job, status: 'PENDING' })
    await processSingleCleanup(job)
    return prisma.mediaCleanup.update.mock.calls.at(-1)[0]
  }

  it.each([
    [0, 60_000],
    [1, 120_000],
    [2, 240_000],
    [3, 480_000],
  ])('processSingleCleanup schedules retry after failure %i with ~%i ms delay', async (retryCount, expectedDelay) => {
    const job = ownedJob({ retryCount })
    deleteImage.mockRejectedValue(new Error('cloudinary unavailable'))
    prisma.mediaCleanup.update.mockResolvedValue({ ...job })

    const before = Date.now()
    await processSingleCleanup(job)
    const after = Date.now()

    const call = prisma.mediaCleanup.update.mock.calls[0][0]
    expect(call.data.status).toBe('PENDING')
    expect(call.data.retryCount).toBe(retryCount + 1)
    expect(call.data.leaseUntil).toBeNull()
    expect(call.data.ownershipToken).toBeNull()
    expect(call.data.nextRetryAt).toBeInstanceOf(Date)
    const scheduled = call.data.nextRetryAt.getTime()
    expect(scheduled).toBeGreaterThanOrEqual(before + expectedDelay * 0.8 - 250)
    expect(scheduled).toBeLessThanOrEqual(after + expectedDelay * 1.2 + 250)
  })

  it('processSingleCleanup marks FAILED_PERMANENTLY on the fifth failure', async () => {
    const job = ownedJob({ retryCount: 4 })
    deleteImage.mockRejectedValue(new Error('cloudinary unavailable'))
    prisma.mediaCleanup.update.mockResolvedValue({ ...job })

    await processSingleCleanup(job)

    const call = prisma.mediaCleanup.update.mock.calls[0][0]
    expect(call.data.status).toBe('FAILED_PERMANENTLY')
    expect(call.data.retryCount).toBe(5)
    expect(call.data.nextRetryAt).toBeUndefined()
    expect(call.data.leaseUntil).toBeNull()
    expect(call.data.ownershipToken).toBeNull()
    expect(call.data.lastError).toBe('cloudinary unavailable')
  })

  it('sanitizes Authorization Bearer tokens from stored lastError', async () => {
    const call = await captureFailureUpdate(
      ownedJob(),
      new Error('Request failed: Authorization: Bearer SECRET-TOKEN-1')
    )
    expect(call.data.lastError).not.toContain('SECRET-TOKEN-1')
    expect(call.data.lastError).not.toContain('Bearer SECRET')
  })

  it('sanitizes bare Bearer tokens from stored lastError', async () => {
    const call = await captureFailureUpdate(
      ownedJob(),
      new Error('401 Unauthorized (Bearer SECRET-TOKEN-2)')
    )
    expect(call.data.lastError).not.toContain('SECRET-TOKEN-2')
  })

  it('sanitizes api credentials in query-string form from stored lastError', async () => {
    const call = await captureFailureUpdate(
      ownedJob(),
      new Error('api_key=KEY-SECRET&api_secret=API-SECRET&signature=SIG-SECRET&timestamp=123')
    )
    expect(call.data.lastError).not.toContain('KEY-SECRET')
    expect(call.data.lastError).not.toContain('API-SECRET')
    expect(call.data.lastError).not.toContain('SIG-SECRET')
  })

  it('sanitizes api credentials in colon form from stored lastError', async () => {
    const call = await captureFailureUpdate(
      ownedJob(),
      new Error('api_secret: API-SECRET-2, api_key: KEY-SECRET-2')
    )
    expect(call.data.lastError).not.toContain('API-SECRET-2')
    expect(call.data.lastError).not.toContain('KEY-SECRET-2')
  })

  it('truncates stored lastError to 500 characters plus ellipsis', async () => {
    const call = await captureFailureUpdate(ownedJob(), new Error('x'.repeat(600)))
    expect(call.data.lastError.length).toBeLessThanOrEqual(503)
    expect(call.data.lastError.endsWith('...')).toBe(true)
  })

  it('propagates database errors when recording completion after successful Cloudinary deletion', async () => {
    const job = ownedJob()
    deleteImage.mockResolvedValue({ result: 'ok' })
    prisma.mediaCleanup.update.mockRejectedValue(new Error('connection terminated'))

    await expect(processSingleCleanup(job)).rejects.toThrow('connection terminated')

    expect(deleteImage).toHaveBeenCalledTimes(1)
    const call = prisma.mediaCleanup.update.mock.calls[0][0]
    expect(call.where.ownershipToken).toBe('token-123')
    expect(call.data.status).toBe('COMPLETED')
  })

  it('treats P2025 on completion update as lost ownership', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const job = ownedJob()
      deleteImage.mockResolvedValue({ result: 'ok' })
      const p2025 = new Error('Record to update not found.')
      p2025.code = 'P2025'
      prisma.mediaCleanup.update.mockRejectedValue(p2025)

      await expect(processSingleCleanup(job)).resolves.toBeUndefined()
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('lost ownership during completion'))
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('propagates database errors when scheduling a retry', async () => {
    const job = ownedJob({ retryCount: 0 })
    deleteImage.mockRejectedValue(new Error('cloudinary unavailable'))
    prisma.mediaCleanup.update.mockRejectedValue(new Error('connection terminated'))

    await expect(processSingleCleanup(job)).rejects.toThrow('connection terminated')
  })

  it('times out a hanging Cloudinary deletion and schedules a retry', async () => {
    vi.useFakeTimers()
    try {
      const job = ownedJob({ retryCount: 0 })
      deleteImage.mockImplementation(() => new Promise(() => {}))
      prisma.mediaCleanup.update.mockResolvedValue({ ...job, status: 'PENDING' })

      const promise = processSingleCleanup(job)
      promise.catch(() => {})

      await vi.advanceTimersByTimeAsync(30_000)
      const after = Date.now()

      expect(deleteImage).toHaveBeenCalledTimes(1)
      expect(prisma.mediaCleanup.update).toHaveBeenCalledTimes(1)
      const call = prisma.mediaCleanup.update.mock.calls[0][0]
      expect(call.data.status).toBe('PENDING')
      expect(call.data.retryCount).toBe(1)
      expect(call.data.lastError).toContain('timed out')
      expect(call.data.leaseUntil).toBeNull()
      expect(call.data.ownershipToken).toBeNull()
      const scheduled = call.data.nextRetryAt.getTime()
      expect(scheduled).toBeGreaterThanOrEqual(after + 48_000 - 250)
      expect(scheduled).toBeLessThanOrEqual(after + 72_000 + 250)

      await promise
    } finally {
      vi.useRealTimers()
    }
  })

  it('completes normally when Cloudinary responds before the timeout', async () => {
    vi.useFakeTimers()
    try {
      const job = ownedJob()
      deleteImage.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({ result: 'ok' }), 10_000))
      )
      prisma.mediaCleanup.update.mockResolvedValue({ ...job, status: 'COMPLETED' })

      const promise = processSingleCleanup(job)
      await vi.advanceTimersByTimeAsync(10_000)
      await promise

      expect(prisma.mediaCleanup.update).toHaveBeenCalledTimes(1)
      expect(prisma.mediaCleanup.update.mock.calls[0][0].data.status).toBe('COMPLETED')

      await vi.advanceTimersByTimeAsync(60_000)
      expect(prisma.mediaCleanup.update).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('enters retry scheduling on Cloudinary request timeout errors', async () => {
    const call = await captureFailureUpdate(ownedJob(), new Error('Request Timeout'))
    expect(call.data.status).toBe('PENDING')
    expect(call.data.retryCount).toBe(1)
    expect(call.data.lastError).toBe('Request Timeout')
  })

  it('treats P2025 on retry scheduling as lost ownership after reclaim', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const job = ownedJob({ retryCount: 0 })
      deleteImage.mockRejectedValue(new Error('network unreachable'))
      const p2025 = new Error('Record to update not found.')
      p2025.code = 'P2025'
      prisma.mediaCleanup.update.mockRejectedValue(p2025)

      await expect(processSingleCleanup(job)).resolves.toBeUndefined()
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('lost ownership during retry scheduling'))
    } finally {
      warnSpy.mockRestore()
    }
  })
})

describe('mediaCleanup worker lifecycle (shutdown tracking)', () => {
  beforeEach(() => vi.resetAllMocks())

  afterEach(async () => {
    vi.useRealTimers()
    await stopCleanupWorker()
  })

  function deferred() {
    let resolve
    let reject
    const promise = new Promise((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
  }

  async function flushMicrotasks(times = 25) {
    for (let i = 0; i < times; i += 1) {
      await Promise.resolve()
    }
  }

  function claimedJobRow() {
    return {
      ...mockJob,
      status: 'IN_PROGRESS',
      ownershipToken: 'token-shutdown',
      leaseUntil: new Date(Date.now() + 300_000),
    }
  }

  // First claim (via whichever claim path the worker uses) returns a job
  // whose Cloudinary deletion blocks on `gate`; later claims return no job
  // so the queue loop always terminates once the gate opens.
  function setupGatedClaim(gate) {
    let claimCalls = 0
    const nextClaim = () => {
      claimCalls += 1
      return claimCalls === 1 ? claimedJobRow() : null
    }
    prisma.$queryRaw.mockImplementation(async () => {
      const job = nextClaim()
      return job ? [job] : []
    })
    prisma.mediaCleanup.findFirst.mockImplementation(async () => nextClaim())
    prisma.mediaCleanup.update.mockResolvedValue(claimedJobRow())
    deleteImage.mockImplementation(() => gate.promise)
    return () => claimCalls
  }

  it('stopCleanupWorker waits for an active queue started via processCleanupQueue', async () => {
    const gate = deferred()
    setupGatedClaim(gate)
    try {
      const queuePromise = processCleanupQueue()
      await flushMicrotasks()
      expect(deleteImage).toHaveBeenCalledTimes(1)

      let stopped = false
      const stopPromise = stopCleanupWorker().then(() => { stopped = true })
      await flushMicrotasks()
      expect(stopped).toBe(false)

      gate.resolve({ result: 'ok' })
      await stopPromise
      expect(stopped).toBe(true)
      await queuePromise
    } finally {
      gate.resolve({ result: 'ok' })
    }
  })

  it('an overlapping queue call does not replace the active queue promise', async () => {
    vi.useFakeTimers()
    const gate = deferred()
    setupGatedClaim(gate)
    try {
      startCleanupWorker()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(deleteImage).toHaveBeenCalledTimes(1)

      // Overlapping call, as a second polling tick would make while the
      // first queue is still blocked in Cloudinary deletion. (The deletion
      // deadline is shorter than the poll interval, so a blocked deletion
      // can no longer span two real interval ticks.)
      const overlapPromise = processCleanupQueue()
      await flushMicrotasks()
      expect(deleteImage).toHaveBeenCalledTimes(1)

      let stopped = false
      const stopPromise = stopCleanupWorker().then(() => { stopped = true })
      await flushMicrotasks()
      expect(stopped).toBe(false)

      gate.resolve({ result: 'ok' })
      await stopPromise
      expect(stopped).toBe(true)
      await overlapPromise
    } finally {
      gate.resolve({ result: 'ok' })
    }
  })

  it('shutdown prevents another job from being claimed', async () => {
    const gate = deferred()
    const getClaimCalls = setupGatedClaim(gate)
    try {
      const queuePromise = processCleanupQueue()
      await flushMicrotasks()
      expect(deleteImage).toHaveBeenCalledTimes(1)

      const stopPromise = stopCleanupWorker()
      gate.resolve({ result: 'ok' })
      await stopPromise
      await queuePromise

      expect(getClaimCalls()).toBe(1)
      expect(deleteImage).toHaveBeenCalledTimes(1)
    } finally {
      gate.resolve({ result: 'ok' })
    }
  })

  it('repeated start/stop calls are safe', async () => {
    startCleanupWorker()
    startCleanupWorker()
    await stopCleanupWorker()
    await stopCleanupWorker()
    await Promise.all([stopCleanupWorker(), stopCleanupWorker()])
    startCleanupWorker()
    await stopCleanupWorker()
    expect(prisma.$queryRaw).not.toHaveBeenCalled()
  })

  it('starting during shutdown does not create a second worker', async () => {
    vi.useFakeTimers()
    const gate = deferred()
    const getClaimCalls = setupGatedClaim(gate)
    try {
      startCleanupWorker()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(deleteImage).toHaveBeenCalledTimes(1)

      const stopPromise = stopCleanupWorker()
      startCleanupWorker()
      gate.resolve({ result: 'ok' })
      await stopPromise
      await flushMicrotasks()

      const callsAfterStop = getClaimCalls()
      await vi.advanceTimersByTimeAsync(180_000)
      expect(getClaimCalls()).toBe(callsAfterStop)
    } finally {
      gate.resolve({ result: 'ok' })
    }
  })

  it('logs interval cycle errors through sanitization', async () => {
    vi.useFakeTimers()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      prisma.$queryRaw.mockRejectedValue(new Error('Authorization: Bearer CYCLE-SECRET'))
      startCleanupWorker()

      await vi.advanceTimersByTimeAsync(60_000)
      await flushMicrotasks()

      const logged = errorSpy.mock.calls.map((call) => call.join(' ')).join('\n')
      expect(logged).toContain('Cycle error:')
      expect(logged).not.toContain('CYCLE-SECRET')
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('logs shutdown errors through sanitization', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const claimGate = deferred()
    try {
      prisma.$queryRaw.mockImplementation(() => claimGate.promise)

      const queuePromise = processCleanupQueue()
      await flushMicrotasks()

      const stopPromise = stopCleanupWorker()
      claimGate.reject(new Error('Authorization: Bearer SHUTDOWN-SECRET'))
      await stopPromise
      await expect(queuePromise).rejects.toThrow('SHUTDOWN-SECRET')

      const logged = errorSpy.mock.calls.map((call) => call.join(' ')).join('\n')
      expect(logged).toContain('Error during shutdown:')
      expect(logged).not.toContain('SHUTDOWN-SECRET')
    } finally {
      errorSpy.mockRestore()
      claimGate.resolve([])
    }
  })

  it('shutdown finishes within the Cloudinary timeout when deletion hangs', async () => {
    vi.useFakeTimers()
    const gate = deferred()
    setupGatedClaim(gate)
    try {
      startCleanupWorker()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(deleteImage).toHaveBeenCalledTimes(1)

      let stopped = false
      const stopPromise = stopCleanupWorker().then(() => { stopped = true })

      await vi.advanceTimersByTimeAsync(30_000)
      await flushMicrotasks()
      expect(stopped).toBe(true)

      await stopPromise
    } finally {
      gate.resolve({ result: 'ok' })
    }
  })
})