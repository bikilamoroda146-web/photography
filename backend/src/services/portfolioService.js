import { prisma } from '../lib/prisma.js'
import {
  createPortfolioProjectSchema,
  updatePortfolioProjectSchema,
  updatePortfolioPublishedSchema,
} from '../validation/portfolioSchemas.js'

function notFound(message = 'Portfolio project not found') {
  const err = new Error(message)
  err.statusCode = 404
  return err
}

function badRequest(message) {
  const err = new Error(message)
  err.statusCode = 400
  return err
}

function serializePortfolioProject(project) {
  return {
    id: project.id,
    title: project.title,
    description: project.description,
    category: project.category,
    mediaId: project.mediaId,
    imageUrl: project.media?.secureUrl ?? null,
    published: project.published,
    featured: project.featured,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  }
}

async function isMediaReferencedElsewhere(client, mediaId, excludePhotoId) {
  const [customerProfile, service] = await Promise.all([
    client.customerProfile.findFirst({
      where: { avatarMediaId: mediaId },
      select: { id: true },
    }),
    client.service.findFirst({
      where: { imageMediaId: mediaId },
      select: { id: true },
    }),
  ])

  return Boolean(customerProfile || service)
}

async function lockMediaAndCheckReferences(tx, mediaId, excludePhotoId) {
  await tx.$queryRaw`SELECT 1 FROM "Media" WHERE id = ${mediaId} FOR UPDATE`

  const referenced = await isMediaReferencedElsewhere(tx, mediaId, excludePhotoId)
  return referenced
}

export async function getPublicPortfolioProjects() {
  const projects = await prisma.photo.findMany({
    where: { published: true },
    orderBy: { createdAt: 'desc' },
    include: { media: true },
  })

  return projects.map(serializePortfolioProject)
}

export async function getAdminPortfolioProjects() {
  const projects = await prisma.photo.findMany({
    orderBy: { createdAt: 'desc' },
    include: { media: true },
  })

  return projects.map(serializePortfolioProject)
}

export async function getAdminPortfolioProjectById(id) {
  const project = await prisma.photo.findUnique({
    where: { id },
    include: { media: true },
  })

  if (!project) {
    throw notFound()
  }

  return serializePortfolioProject(project)
}

export async function createPortfolioProject(data) {
  const parsed = createPortfolioProjectSchema.safeParse(data)
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const { title, description, category, mediaId, published, featured } = parsed.data

  if (mediaId) {
    const media = await prisma.media.findUnique({
      where: { id: mediaId },
    })
    if (!media) {
      throw badRequest('Invalid mediaId: media record not found.')
    }
    if (media.kind !== 'photo') {
      throw badRequest('Invalid mediaId: media must be a photo.')
    }
  }

  const project = await prisma.photo.create({
    data: {
      title: title.trim(),
      description: description.trim(),
      category: category.trim(),
      mediaId: mediaId ?? null,
      published: published ?? false,
      featured: featured ?? false,
    },
    include: { media: true },
  })

  return serializePortfolioProject(project)
}

export async function updatePortfolioProject(id, data) {
  const parsed = updatePortfolioProjectSchema.safeParse(data)
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const project = await prisma.photo.findUnique({
    where: { id },
  })

  if (!project) {
    throw notFound()
  }

  const updateData = {}

  if (parsed.data.title !== undefined) {
    updateData.title = parsed.data.title.trim()
  }

  if (parsed.data.description !== undefined) {
    updateData.description = parsed.data.description.trim()
  }

  if (parsed.data.category !== undefined) {
    updateData.category = parsed.data.category.trim()
  }

  if (parsed.data.mediaId !== undefined) {
    if (parsed.data.mediaId) {
      const media = await prisma.media.findUnique({
        where: { id: parsed.data.mediaId },
      })
      if (!media) {
        throw badRequest('Invalid mediaId: media record not found.')
      }
      if (media.kind !== 'photo') {
        throw badRequest('Invalid mediaId: media must be a photo.')
      }
    }
    updateData.mediaId = parsed.data.mediaId
  }

  if (parsed.data.published !== undefined) {
    updateData.published = parsed.data.published
  }

  if (parsed.data.featured !== undefined) {
    updateData.featured = parsed.data.featured
  }

  const updated = await prisma.photo.update({
    where: { id },
    data: updateData,
    include: { media: true },
  })

  return serializePortfolioProject(updated)
}

export async function updatePortfolioPublishedStatus(id, published) {
  const parsed = updatePortfolioPublishedSchema.safeParse({ published })
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const project = await prisma.photo.findUnique({
    where: { id },
  })

  if (!project) {
    throw notFound()
  }

  const updated = await prisma.photo.update({
    where: { id },
    data: { published: parsed.data.published },
    include: { media: true },
  })

  return serializePortfolioProject(updated)
}

export async function deletePortfolioProject(id) {
  const project = await prisma.photo.findUnique({
    where: { id },
    include: { media: true },
  })

  if (!project) {
    throw notFound()
  }

  const media = project.media
  const mediaId = media?.id
  const publicId = media?.publicId

  await prisma.$transaction(async (tx) => {
    await tx.photo.delete({ where: { id } })

    if (mediaId) {
      const referenced = await lockMediaAndCheckReferences(tx, mediaId, id)

      if (!referenced) {
        await tx.mediaCleanup.create({
          data: {
            mediaId,
            publicId,
            status: 'PENDING',
            nextRetryAt: new Date(),
          },
        })
        await tx.media.delete({ where: { id: mediaId } })
      }
    }
  })

  return { ok: true, message: 'Portfolio project deleted.' }
}

export { serializePortfolioProject }