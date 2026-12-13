import { prisma } from '../lib/prisma.js'
import { deleteImage } from '../services/cloudinaryService.js'
import { randomUUID } from 'crypto'

const MAX_RETRIES = 5
const BASE_DELAY_MS = 60_000
const MAX_DELAY_MS = 24 * 60 * 60 * 1000
const JITTER_FACTOR = 0.2
const LEASE_DURATION_MS = 5 * 60 * 1000
const CLOUDINARY_DELETE_TIMEOUT_MS = 30_000
const POLL_INTERVAL_MS = 60_000
const MAX_ERROR_LENGTH = 500

let isProcessing = false
let workerInterval = null
let isShuttingDown = false
let currentProcessingPromise = null
let stopPromise = null

function calculateNextRetry(retryCount) {
  const exponentialDelay = BASE_DELAY_MS * Math.pow(2, retryCount)
  const cappedDelay = Math.min(exponentialDelay, MAX_DELAY_MS)
  const jitter = cappedDelay * JITTER_FACTOR * (Math.random() * 2 - 1)
  return new Date(Date.now() + cappedDelay + jitter)
}

function sanitizeError(error) {
  if (!error) return 'Unknown error'
  let message = String(error.message || error)
  
  message = message.replace(/Bearer\s+[^&\s]+/gi, 'Bearer ***')
  message = message.replace(/authorization[=:]\s*(?:Bearer\s+)?[^&\s]+/gi, 'authorization=***')
  message = message.replace(/api_key[=:]\s*[^&\s]+/gi, 'api_key=***')
  message = message.replace(/api_secret[=:]\s*[^&\s]+/gi, 'api_secret=***')
  message = message.replace(/signature[=:]\s*[^&\s]+/gi, 'signature=***')
  message = message.replace(/token[=:]\s*[^&\s]+/gi, 'token=***')
  message = message.replace(/url[=:]\s*[^&\s]+/gi, 'url=***')
  
  if (message.length > MAX_ERROR_LENGTH) {
    message = message.substring(0, MAX_ERROR_LENGTH) + '...'
  }
  
  return message
}

export async function claimNextJob() {
  const now = new Date()
  const leaseUntil = new Date(Date.now() + LEASE_DURATION_MS)
  const ownershipToken = randomUUID()

  const rows = await prisma.$queryRaw`
    UPDATE "MediaCleanup"
    SET "status" = 'IN_PROGRESS',
        "leaseUntil" = ${leaseUntil},
        "ownershipToken" = ${ownershipToken},
        "updatedAt" = ${now}
    WHERE "id" = (
      SELECT "id"
      FROM "MediaCleanup"
      WHERE "retryCount" < ${MAX_RETRIES}
        AND (
          ("status" = 'PENDING' AND "nextRetryAt" <= ${now})
          OR ("status" = 'IN_PROGRESS' AND "leaseUntil" < ${now})
        )
      ORDER BY "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING *
  `

  return rows[0] ?? null
}

async function deleteImageWithTimeout(publicId) {
  let timeoutId
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Cloudinary deletion timed out after ${CLOUDINARY_DELETE_TIMEOUT_MS}ms`))
    }, CLOUDINARY_DELETE_TIMEOUT_MS)
  })

  try {
    return await Promise.race([deleteImage(publicId), timeoutPromise])
  } finally {
    clearTimeout(timeoutId)
  }
}

async function updateJobIfOwned(updateArgs) {
  try {
    return await prisma.mediaCleanup.update(updateArgs)
  } catch (error) {
    if (error && error.code === 'P2025') return null
    throw error
  }
}

export async function processSingleCleanup(job) {
  try {
    const result = await deleteImageWithTimeout(job.publicId)

    if (result.result === 'ok' || result.result === 'not found') {
      const finalStatus = result.result === 'not found' ? 'ASSET_NOT_FOUND' : 'COMPLETED'

      const updated = await updateJobIfOwned({
        where: {
          id: job.id,
          status: 'IN_PROGRESS',
          ownershipToken: job.ownershipToken,
        },
        data: {
          status: finalStatus,
          leaseUntil: null,
          ownershipToken: null,
          updatedAt: new Date(),
        },
      })

      if (!updated) {
        console.warn(`[MediaCleanup] Job ${job.id} lost ownership during completion`)
      }
      return
    }

    throw new Error(`Unexpected Cloudinary result: ${result.result}`)
  } catch (error) {
    const nextRetryCount = job.retryCount + 1
    const isMaxRetries = nextRetryCount >= MAX_RETRIES

    if (isMaxRetries) {
      const updated = await updateJobIfOwned({
        where: {
          id: job.id,
          status: 'IN_PROGRESS',
          ownershipToken: job.ownershipToken,
        },
        data: {
          status: 'FAILED_PERMANENTLY',
          retryCount: nextRetryCount,
          lastError: sanitizeError(error),
          leaseUntil: null,
          ownershipToken: null,
          updatedAt: new Date(),
        },
      })

      if (!updated) {
        console.warn(`[MediaCleanup] Job ${job.id} lost ownership during permanent failure`)
      }
      return
    }

    const nextRetryAt = calculateNextRetry(job.retryCount)

    const updated = await updateJobIfOwned({
      where: {
        id: job.id,
        status: 'IN_PROGRESS',
        ownershipToken: job.ownershipToken,
      },
      data: {
        status: 'PENDING',
        retryCount: nextRetryCount,
        lastError: sanitizeError(error),
        nextRetryAt,
        leaseUntil: null,
        ownershipToken: null,
        updatedAt: new Date(),
      },
    })

    if (!updated) {
      console.warn(`[MediaCleanup] Job ${job.id} lost ownership during retry scheduling`)
    }
  }
}

async function runCleanupQueue() {
  while (!isShuttingDown) {
    const job = await claimNextJob()
    if (!job) break

    await processSingleCleanup(job)
  }
}

export function processCleanupQueue() {
  if (isProcessing || isShuttingDown) return Promise.resolve()

  isProcessing = true
  const promise = runCleanupQueue().finally(() => {
    isProcessing = false
    if (currentProcessingPromise === promise) {
      currentProcessingPromise = null
    }
  })
  currentProcessingPromise = promise
  return promise
}

export function startCleanupWorker() {
  if (stopPromise) {
    console.log('[MediaCleanup] Cannot start worker while shutdown is in progress')
    return
  }

  if (workerInterval) {
    console.log('[MediaCleanup] Worker already running')
    return
  }

  isShuttingDown = false
  workerInterval = setInterval(() => {
    processCleanupQueue().catch((err) => {
      console.error('[MediaCleanup] Cycle error:', sanitizeError(err))
    })
  }, POLL_INTERVAL_MS)

  console.log('[MediaCleanup] Worker started, polling every', POLL_INTERVAL_MS, 'ms')
}

export async function stopCleanupWorker() {
  if (stopPromise) return stopPromise

  if (!workerInterval && !isProcessing && !currentProcessingPromise) {
    console.log('[MediaCleanup] Worker already stopped')
    return
  }

  const shutdown = (async () => {
    console.log('[MediaCleanup] Shutting down worker...')
    isShuttingDown = true

    if (workerInterval) {
      clearInterval(workerInterval)
      workerInterval = null
    }

    if (currentProcessingPromise) {
      console.log('[MediaCleanup] Waiting for active processing to complete...')
      try {
        await currentProcessingPromise
      } catch (err) {
        console.error('[MediaCleanup] Error during shutdown:', sanitizeError(err))
      }
      currentProcessingPromise = null
    }

    console.log('[MediaCleanup] Worker stopped')
  })()

  stopPromise = shutdown
  try {
    await shutdown
  } finally {
    if (stopPromise === shutdown) {
      stopPromise = null
    }
    isShuttingDown = false
  }
}