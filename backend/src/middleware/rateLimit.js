import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { RedisStore } from 'rate-limit-redis'
import Redis from 'ioredis'
import { env } from '../config/env.js'

let redisClient = null
if (env.NODE_ENV === 'production') {
  redisClient = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 })
  redisClient.on('error', (err) => {
    console.error('Redis error:', err.message)
  })
}

function makeStore() {
  if (env.NODE_ENV !== 'production') return undefined
  if (!redisClient) throw new Error('Redis required in production')
  return new RedisStore({ sendCommand: (...args) => redisClient.call(...args) })
}

function baseOptions() {
  return {
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({ error: 'Too Many Requests', message: 'Rate limit exceeded. Try again later.' })
    },
  }
}

const normalizeAccount = (value) => String(value || '').trim().toLowerCase()

const isTestEnv = env.NODE_ENV === 'test'
const registerMax = isTestEnv ? 100 : 5
const loginMax = isTestEnv ? 100 : 5
const passwordResetMax = isTestEnv ? 100 : 3
const verificationResendMax = isTestEnv ? 100 : 3
const resetPasswordConfirmMax = isTestEnv ? 100 : 5

export const registerLimiter = rateLimit({
  ...baseOptions(),
  windowMs: 60 * 60 * 1000,
  max: registerMax,
  keyGenerator: (req) => `reg:${ipKeyGenerator(req.ip)}`,
  store: makeStore(),
})

export const loginLimiter = rateLimit({
  ...baseOptions(),
  windowMs: 15 * 60 * 1000,
  max: loginMax,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${ipKeyGenerator(req.ip)}:${normalizeAccount(req.body?.email)}`,
  store: makeStore(),
})

export const passwordResetLimiter = rateLimit({
  ...baseOptions(),
  windowMs: 60 * 60 * 1000,
  max: passwordResetMax,
  keyGenerator: (req) => `reset:${normalizeAccount(req.body?.email)}`,
  store: makeStore(),
})

export const verificationResendLimiter = rateLimit({
  ...baseOptions(),
  windowMs: 60 * 60 * 1000,
  max: verificationResendMax,
  keyGenerator: (req) => `verify:${normalizeAccount(req.body?.email)}`,
  store: makeStore(),
})

export const resetPasswordConfirmLimiter = rateLimit({
  ...baseOptions(),
  windowMs: 15 * 60 * 1000,
  max: resetPasswordConfirmMax,
  keyGenerator: (req) => `reset-confirm:${ipKeyGenerator(req.ip)}`,
  store: makeStore(),
})

export async function connectRateLimitRedis() {
  if (redisClient) {
    await redisClient.connect()
  }
}

export async function closeRateLimitRedis() {
  if (redisClient) {
    await redisClient.quit()
    redisClient = null
  }
}
