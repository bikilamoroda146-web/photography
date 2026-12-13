import { beforeAll, afterAll, afterEach, vi } from 'vitest'
import { addCapturedEmail, clearCapturedEmails } from '../helpers/email-capture.js'

let _testPrisma = null
let _getTestPrisma = null
let _disconnectTestPrisma = null
let _testRegistry = null

vi.mock('../../src/lib/prisma.js', () => ({
  get prisma() {
    if (!_testPrisma) {
      _testPrisma = _getTestPrisma()
    }
    return _testPrisma
  }
}))

vi.mock('../../src/services/emailService.js', () => {
  const mockSendVerificationEmail = vi.fn(async (to, token) => {
    addCapturedEmail({ to, token, timestamp: new Date() })
    return { sent: true, mock: true }
  })
  const mockSendPasswordResetEmail = vi.fn(async (to, token) => {
    addCapturedEmail({ to, token, type: 'reset', timestamp: new Date() })
    return { sent: true, mock: true }
  })
  return {
    sendVerificationEmail: mockSendVerificationEmail,
    sendPasswordResetEmail: mockSendPasswordResetEmail,
    isEmailConfigured: () => true,
  }
})

const { verifyTestDatabase } = await import('../helpers/test-db-guard.js')
await verifyTestDatabase()

const testPrismaHelpers = await import('../helpers/test-prisma.js')
_getTestPrisma = testPrismaHelpers.getTestPrisma
_disconnectTestPrisma = testPrismaHelpers.disconnectTestPrisma

const registryModule = await import('../helpers/test-registry.js')
_testRegistry = registryModule.testRegistry

const { prisma } = await import('../../src/lib/prisma.js')

function logTiming(label, start) {
  const elapsed = Date.now() - start
  if (elapsed > 100) {
    console.log(`[TIMING] ${label}: ${elapsed}ms`)
  }
}

beforeAll(async () => {
  const start = Date.now()
  await _testRegistry.cleanup()
  logTiming('beforeAll cleanup', start)
})

afterEach(async () => {
  const start = Date.now()
  await _testRegistry.cleanup()
  logTiming('afterEach cleanup', start)
  clearCapturedEmails()
})

afterAll(async () => {
  const start = Date.now()
  try {
    await _testRegistry.cleanup()
    logTiming('afterAll cleanup', start)
  } catch (err) {
    console.error('[setup] Final cleanup failed:', err.message)
    throw err
  } finally {
    await _disconnectTestPrisma()
  }
})

export { prisma }