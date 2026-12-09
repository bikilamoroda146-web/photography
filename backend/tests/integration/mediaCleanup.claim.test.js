import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { randomUUID } from 'crypto'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { claimNextJob } from '../../src/jobs/mediaCleanup.js'

const LEASE_MS = 5 * 60 * 1000

async function insertJob(testPrisma, overrides = {}) {
  return testPrisma.mediaCleanup.create({
    data: {
      mediaId: randomUUID(),
      publicId: `test-claim-${randomUUID()}`,
      status: 'PENDING',
      retryCount: 0,
      nextRetryAt: new Date(Date.now() - 1000),
      ...overrides,
    },
  })
}

describe('mediaCleanup claimNextJob (real PostgreSQL)', () => {
  let testPrisma

  beforeAll(async () => {
    testPrisma = getTestPrisma()
    await testPrisma.mediaCleanup.deleteMany({
      where: { publicId: { startsWith: 'test-claim-' } },
    })
  })

  afterEach(async () => {
    await testPrisma.mediaCleanup.deleteMany({
      where: { publicId: { startsWith: 'test-claim-' } },
    })
  })

  it('produces exactly one winner among concurrent claims for a single eligible job', async () => {
    const job = await insertJob(testPrisma)
    const before = Date.now()

    const results = await Promise.all(Array.from({ length: 10 }, () => claimNextJob()))
    const after = Date.now()

    const winners = results.filter(Boolean)
    expect(winners).toHaveLength(1)
    expect(winners[0].id).toBe(job.id)
    expect(winners[0].status).toBe('IN_PROGRESS')
    expect(winners[0].ownershipToken).toBeTruthy()

    const dbRow = await testPrisma.mediaCleanup.findUnique({ where: { id: job.id } })
    expect(dbRow.status).toBe('IN_PROGRESS')
    expect(dbRow.ownershipToken).toBe(winners[0].ownershipToken)
    const leaseTime = new Date(dbRow.leaseUntil).getTime()
    expect(leaseTime).toBeGreaterThanOrEqual(before + LEASE_MS - 1000)
    expect(leaseTime).toBeLessThanOrEqual(after + LEASE_MS + 1000)
  })

  it('does not claim a PENDING job whose nextRetryAt is in the future', async () => {
    await insertJob(testPrisma, { nextRetryAt: new Date(Date.now() + 60_000) })
    expect(await claimNextJob()).toBeNull()
  })

  it('reclaims an IN_PROGRESS job with an expired lease', async () => {
    const expiredToken = randomUUID()
    const job = await insertJob(testPrisma, {
      status: 'IN_PROGRESS',
      leaseUntil: new Date(Date.now() - 1000),
      ownershipToken: expiredToken,
      nextRetryAt: null,
    })

    const claimed = await claimNextJob()
    expect(claimed).not.toBeNull()
    expect(claimed.id).toBe(job.id)
    expect(claimed.status).toBe('IN_PROGRESS')
    expect(claimed.ownershipToken).toBeTruthy()
    expect(claimed.ownershipToken).not.toBe(expiredToken)
  })

  it('does not claim an IN_PROGRESS job with an unexpired lease', async () => {
    await insertJob(testPrisma, {
      status: 'IN_PROGRESS',
      leaseUntil: new Date(Date.now() + LEASE_MS),
      nextRetryAt: null,
    })
    expect(await claimNextJob()).toBeNull()
  })

  it('does not claim a job that has reached the retry limit', async () => {
    await insertJob(testPrisma, { retryCount: 5 })
    expect(await claimNextJob()).toBeNull()
  })
})
