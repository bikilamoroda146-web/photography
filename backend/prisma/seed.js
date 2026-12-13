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

      // Portfolio: Media records (fake Cloudinary publicIds for seed data)
      const portfolioMediaData = [
        {
          publicId: 'sami-photography/seed/portraits-together',
          url: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/portraits-together.jpg',
          secureUrl: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/portraits-together.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2048000,
          width: 1920,
          height: 2560,
          kind: 'photo',
        },
        {
          publicId: 'sami-photography/seed/community-gathering',
          url: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/community-gathering.jpg',
          secureUrl: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/community-gathering.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 3145000,
          width: 2560,
          height: 1920,
          kind: 'photo',
        },
        {
          publicId: 'sami-photography/seed/wedding-portrait',
          url: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/wedding-portrait.jpg',
          secureUrl: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/wedding-portrait.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2856000,
          width: 1920,
          height: 2560,
          kind: 'photo',
        },
        {
          publicId: 'sami-photography/seed/worship-service',
          url: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/worship-service.jpg',
          secureUrl: 'https://res.cloudinary.com/demo/image/upload/sami-photography/seed/worship-service.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2560000,
          width: 2560,
          height: 1920,
          kind: 'photo',
        },
      ]

      for (const m of portfolioMediaData) {
        const existing = await tx.media.findUnique({ where: { publicId: m.publicId } })
        if (!existing) {
          await tx.media.create({ data: m })
          console.log(`Media created: ${m.publicId}`)
        } else {
          console.log(`Media already exists: ${m.publicId}`)
        }
      }

      // Portfolio: Photo records (published: true)
      const portfolioProjects = [
        {
          title: 'Portraits Together',
          description: 'Two students pose together against a neutral backdrop, capturing genuine connection.',
          category: 'Portraits',
          published: true,
          featured: true,
          mediaPublicId: 'sami-photography/seed/portraits-together',
        },
        {
          title: 'A Community Gathering',
          description: 'A community gathers beside a fountain, shared moments in afternoon light.',
          category: 'Events',
          published: true,
          featured: false,
          mediaPublicId: 'sami-photography/seed/community-gathering',
        },
        {
          title: 'Wedding Portrait',
          description: 'A newlywed couple shares a quiet moment during golden hour.',
          category: 'Weddings',
          published: true,
          featured: true,
          mediaPublicId: 'sami-photography/seed/wedding-portrait',
        },
        {
          title: 'Worship Service',
          description: 'A worshipper raises her hands during a gathering, captured with reverence.',
          category: 'Events',
          published: true,
          featured: false,
          mediaPublicId: 'sami-photography/seed/worship-service',
        },
      ]

      const createdMedia = await tx.media.findMany({
        where: { publicId: { startsWith: 'sami-photography/seed/' } },
      })
      const mediaByPublicId = Object.fromEntries(createdMedia.map((m) => [m.publicId, m.id]))

      for (const p of portfolioProjects) {
        const mediaId = mediaByPublicId[p.mediaPublicId]
        if (!mediaId) {
          console.warn(`Media not found for ${p.mediaPublicId}, skipping photo: ${p.title}`)
          continue
        }
        const existing = await tx.photo.findFirst({ where: { title: p.title } })
        if (!existing) {
          await tx.photo.create({
            data: {
              title: p.title,
              description: p.description,
              category: p.category,
              mediaId,
              published: p.published,
              featured: p.featured,
            },
          })
          console.log(`Photo created: ${p.title}`)
        } else {
          console.log(`Photo already exists: ${p.title}`)
        }
      }

      // Services: 4 active services with CUSTOM pricing (no fixed price)
      const services = [
        {
          name: 'Portrait Photography',
          description: 'Professional portrait sessions for individuals, families, and professionals. Studio or on-location.',
          pricingType: 'CUSTOM',
          fixedPrice: null,
          currency: 'ETB',
          active: true,
        },
        {
          name: 'Wedding Photography',
          description: 'Full-day wedding coverage including preparation, ceremony, and reception. Custom packages available.',
          pricingType: 'CUSTOM',
          fixedPrice: null,
          currency: 'ETB',
          active: true,
        },
        {
          name: 'Event Photography',
          description: 'Corporate events, conferences, and private celebrations. Candid and formal coverage.',
          pricingType: 'CUSTOM',
          fixedPrice: null,
          currency: 'ETB',
          active: true,
        },
        {
          name: 'Commercial Photography',
          description: 'Product, branding, and marketing photography for businesses. Studio and lifestyle shoots.',
          pricingType: 'CUSTOM',
          fixedPrice: null,
          currency: 'ETB',
          active: true,
        },
      ]

      for (const s of services) {
        const existing = await tx.service.findUnique({ where: { name: s.name } })
        if (!existing) {
          await tx.service.create({ data: s })
          console.log(`Service created: ${s.name}`)
        } else {
          console.log(`Service already exists: ${s.name}`)
        }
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