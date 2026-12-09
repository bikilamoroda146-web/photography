import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'
import argon2 from 'argon2'

async function main() {
  // Safety checks
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seeding is not allowed in production.')
  }
  if (process.env.SEED_ALLOW !== 'true') {
    throw new Error('SEED_ALLOW must be set to true to run seeding.')
  }

  const url = new URL(process.env.DATABASE_URL)
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('Database host must be localhost or 127.0.0.1.')
  }
  const dbName = url.pathname.replace('/', '')
  if (dbName !== 'sami_photography') {
    throw new Error('Database name must be sami_photography.')
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  const adapter = new PrismaPg(pool)
  const prisma = new PrismaClient({ adapter })

  try {
    await prisma.$transaction(async (tx) => {
      // Advisory lock to serialize concurrent seed runs
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8675309)`

      // SiteSettings singleton
      const existingSettings = await tx.siteSettings.findUnique({ where: { key: 'singleton' } })
      if (!existingSettings) {
        await tx.siteSettings.create({
          data: {
            key: 'singleton',
            businessName: 'SAMI PHOTOGRAPHY & DIGITAL SERVICES',
            description: '',
            contactEmail: '',
            location: '',
            showPortfolio: true,
            showServices: true,
          },
        })
        console.log('SiteSettings created.')
      } else {
        console.log('SiteSettings already exists; skipped.')
      }

      // Admin account
      const adminCount = await tx.user.count({ where: { role: 'ADMIN' } })
      if (adminCount === 0) {
        const email = process.env.SEED_ADMIN_EMAIL
        const password = process.env.SEED_ADMIN_PASSWORD
        if (!email || !password) {
          throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required when no admin exists.')
        }
        const normalizedEmail = email.trim().toLowerCase()
        const passwordHash = await argon2.hash(password, { type: argon2.argon2id })
        await tx.user.create({
          data: {
            email: normalizedEmail,
            passwordHash,
            role: 'ADMIN',
            emailVerifiedAt: new Date(),
          },
        })
        console.log('Admin account created.')
      } else {
        console.log('Admin account already exists; skipped.')
      }
    })
  } finally {
    await prisma.$disconnect()
    await pool.end()
  }
}

main().catch(() => {
  console.error('Seed failed: an error occurred. Check configuration and try again.')
  process.exit(1)
})
