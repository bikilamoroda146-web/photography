import 'dotenv/config'
import app from './app.js'
import { env } from './config/env.js'
import { connectRateLimitRedis, closeRateLimitRedis } from './middleware/rateLimit.js'
import { startCleanupWorker, stopCleanupWorker } from './jobs/mediaCleanup.js'

async function start() {
  if (env.NODE_ENV === 'production') {
    await connectRateLimitRedis()
  }
  const server = app.listen(env.PORT, () => {
    console.log(`Backend running on http://localhost:${env.PORT}`)
  })

  startCleanupWorker()

  const shutdown = async () => {
    console.log('Shutting down gracefully...')
    await stopCleanupWorker()
    server.close()
    await closeRateLimitRedis()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

start().catch((err) => {
  console.error('Startup failed:', err.message)
  process.exit(1)
})