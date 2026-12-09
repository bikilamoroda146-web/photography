import { getTestPrisma } from './test-prisma.js'

export const CLEANUP_ORDER = [
  'passwordResetToken',
  'emailVerificationToken',
  'session',
  'bookingStatusHistory',
  'refund',
  'payment',
  'bookingItem',
  'booking',
  'inquiry',
  'photo',
  'media',
  'service',
  'customerSettings',
  'customerProfile',
  'user',
]

class TestRegistry {
  #ids = new Map()
  #adminIds = new Set()

  register(modelName, id) {
    if (!CLEANUP_ORDER.includes(modelName)) {
      throw new Error('Model ' + modelName + ' not allowed for test registry')
    }
    if (!this.#ids.has(modelName)) {
      this.#ids.set(modelName, new Set())
    }
    this.#ids.get(modelName).add(id)
  }

  registerAdmin(id) {
    this.#adminIds.add(id)
  }

  async cleanup() {
    const start = Date.now()
    const cleanedModels = []
    const failedModels = []

    for (const modelName of CLEANUP_ORDER) {
      const ids = this.#ids.get(modelName)
      if (!ids || ids.size === 0) continue

      const modelStart = Date.now()
      try {
        if (modelName === 'user') {
          const idArray = Array.from(ids)
          await getTestPrisma().user.deleteMany({
            where: {
              id: { in: idArray },
              role: 'CUSTOMER',
            },
          })
        } else {
          await getTestPrisma()[modelName].deleteMany({
            where: { id: { in: Array.from(ids) } },
          })
        }
        cleanedModels.push(modelName)
        const modelElapsed = Date.now() - modelStart
        if (modelElapsed > 50) {
          console.log(`[TIMING] cleanup ${modelName}: ${modelElapsed}ms (${ids.size} ids)`)
        }
      } catch (err) {
        console.error('[registry] Cleanup failed for model: ' + modelName)
        failedModels.push(modelName)
      }
    }

    // Clean up ADMIN fixtures explicitly
    if (this.#adminIds.size > 0) {
      const adminStart = Date.now()
      try {
        await getTestPrisma().user.deleteMany({
          where: {
            id: { in: Array.from(this.#adminIds) },
            role: 'ADMIN',
          },
        })
        cleanedModels.push('user (ADMIN fixtures)')
        const adminElapsed = Date.now() - adminStart
        console.log(`[TIMING] cleanup ADMIN fixtures: ${adminElapsed}ms (${this.#adminIds.size} ids)`)
      } catch (err) {
        console.error('[registry] Cleanup failed for ADMIN fixtures')
        failedModels.push('user (ADMIN fixtures)')
      }
    }

    for (const modelName of cleanedModels) {
      if (modelName === 'user (ADMIN fixtures)') {
        this.#adminIds.clear()
      } else {
        this.#ids.delete(modelName)
      }
    }

    const totalElapsed = Date.now() - start
    if (totalElapsed > 100) {
      console.log(`[TIMING] testRegistry.cleanup() total: ${totalElapsed}ms`)
    }

    if (failedModels.length > 0) {
      throw new Error('Test registry cleanup error: cleanup failed for models: ' + failedModels.join(', '))
    }
  }
}

export const testRegistry = new TestRegistry()