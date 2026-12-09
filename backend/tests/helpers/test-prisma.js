import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

let _testPrisma = null
let _pool = null

function createTestPrisma() {
  if (_testPrisma) return _testPrisma

  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set')
  }

  _pool = new Pool({ connectionString: databaseUrl })
  const adapter = new PrismaPg(_pool)
  _testPrisma = new PrismaClient({ adapter })
  return _testPrisma
}

export function getTestPrisma() {
  return createTestPrisma()
}

export async function disconnectTestPrisma() {
  if (_testPrisma) {
    await _testPrisma.$disconnect()
    _testPrisma = null
  }
  if (_pool) {
    await _pool.end()
    _pool = null
  }
}