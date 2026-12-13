import { prisma } from '../lib/prisma.js'
import {
  createServiceSchema,
  updateServiceDetailsSchema,
  updateServiceActiveSchema,
} from '../validation/serviceSchemas.js'

function notFound(message = 'Service not found') {
  const err = new Error(message)
  err.statusCode = 404
  return err
}

function badRequest(message) {
  const err = new Error(message)
  err.statusCode = 400
  return err
}

function serializeService(service) {
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    pricingType: service.pricingType,
    fixedPrice: service.fixedPrice,
    currency: service.currency,
    imageMediaId: service.imageMediaId,
    imageUrl: service.imageMedia?.secureUrl ?? null,
    active: service.active,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
  }
}

async function validateImageMedia(imageMediaId, excludeServiceId = null) {
  if (!imageMediaId) {
    return null
  }

  const media = await prisma.media.findUnique({
    where: { id: imageMediaId },
  })
  if (!media) {
    throw badRequest('Invalid imageMediaId: media record not found.')
  }
  if (media.kind !== 'service') {
    throw badRequest('Invalid imageMediaId: media must be a service image.')
  }

  const assignedService = await prisma.service.findFirst({
    where: {
      imageMediaId,
      ...(excludeServiceId ? { id: { not: excludeServiceId } } : {}),
    },
    select: { id: true },
  })
  if (assignedService) {
    throw badRequest('Invalid imageMediaId: media is already assigned to another service.')
  }

  return media
}

function toBadRequestIfUniqueViolation(error) {
  if (error && error.code === 'P2002') {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : ''
    if (target.includes('imageMediaId')) {
      throw badRequest('Invalid imageMediaId: media is already assigned to another service.')
    }
    throw badRequest('A service with this name already exists.')
  }
  throw error
}

async function isMediaReferencedElsewhere(client, mediaId) {
  const [photo, customerProfile, service] = await Promise.all([
    client.photo.findFirst({
      where: { mediaId },
      select: { id: true },
    }),
    client.customerProfile.findFirst({
      where: { avatarMediaId: mediaId },
      select: { id: true },
    }),
    client.service.findFirst({
      where: { imageMediaId: mediaId },
      select: { id: true },
    }),
  ])

  return Boolean(photo || customerProfile || service)
}

async function enqueueMediaCleanupIfUnreferenced(tx, mediaId) {
  if (!mediaId) {
    return
  }

  const media = await tx.media.findUnique({
    where: { id: mediaId },
    select: { publicId: true },
  })
  if (!media) {
    return
  }

  await tx.$queryRaw`SELECT 1 FROM "Media" WHERE id = ${mediaId} FOR UPDATE`

  const referenced = await isMediaReferencedElsewhere(tx, mediaId)
  if (!referenced) {
    await tx.mediaCleanup.create({
      data: {
        mediaId,
        publicId: media.publicId,
        status: 'PENDING',
        nextRetryAt: new Date(),
      },
    })
    await tx.media.delete({ where: { id: mediaId } })
  }
}

export async function getPublicServices() {
  const services = await prisma.service.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
    include: { imageMedia: true },
  })

  return services.map(serializeService)
}

export async function getPublicServiceById(id) {
  const service = await prisma.service.findFirst({
    where: { id, active: true },
    include: { imageMedia: true },
  })

  if (!service) {
    throw notFound()
  }

  return serializeService(service)
}

export async function getAdminServices() {
  const services = await prisma.service.findMany({
    orderBy: { name: 'asc' },
    include: { imageMedia: true },
  })

  return services.map(serializeService)
}

export async function createService(data) {
  const parsed = createServiceSchema.safeParse(data)
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const { name, description, pricingType, fixedPrice, currency, imageMediaId, active } = parsed.data

  await validateImageMedia(imageMediaId)

  const existingService = await prisma.service.findUnique({
    where: { name: name.trim() },
  })
  if (existingService) {
    throw badRequest('A service with this name already exists.')
  }

  let service
  try {
    service = await prisma.service.create({
      data: {
        name: name.trim(),
        description: description.trim(),
        pricingType,
        fixedPrice: fixedPrice ?? null,
        currency: currency ?? 'ETB',
        imageMediaId: imageMediaId ?? null,
        active: active ?? true,
      },
      include: { imageMedia: true },
    })
  } catch (error) {
    toBadRequestIfUniqueViolation(error)
  }

  return serializeService(service)
}

export async function updateService(id, data) {
  const parsed = updateServiceDetailsSchema.safeParse(data)
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const service = await prisma.service.findUnique({
    where: { id },
  })

  if (!service) {
    throw notFound()
  }

  const updateData = {}

  if (parsed.data.name !== undefined) {
    const existingService = await prisma.service.findUnique({
      where: { name: parsed.data.name.trim() },
    })
    if (existingService && existingService.id !== id) {
      throw badRequest('A service with this name already exists.')
    }
    updateData.name = parsed.data.name.trim()
  }

  if (parsed.data.description !== undefined) {
    updateData.description = parsed.data.description.trim()
  }

  if (parsed.data.pricingType !== undefined) {
    updateData.pricingType = parsed.data.pricingType
    if (parsed.data.pricingType === 'CUSTOM') {
      updateData.fixedPrice = null
    }
  }

  if (parsed.data.fixedPrice !== undefined) {
    updateData.fixedPrice = parsed.data.fixedPrice
  }

  if (parsed.data.currency !== undefined) {
    updateData.currency = parsed.data.currency
  }

  if (parsed.data.imageMediaId !== undefined) {
    if (parsed.data.imageMediaId) {
      await validateImageMedia(parsed.data.imageMediaId, id)
    }
    updateData.imageMediaId = parsed.data.imageMediaId
  }

  const oldImageMediaId = service.imageMediaId
  const imageReplacedOrRemoved = oldImageMediaId
    && parsed.data.imageMediaId !== undefined
    && parsed.data.imageMediaId !== oldImageMediaId

  let updated
  try {
    if (imageReplacedOrRemoved) {
      updated = await prisma.$transaction(async (tx) => {
        const result = await tx.service.update({
          where: { id },
          data: updateData,
          include: { imageMedia: true },
        })
        await enqueueMediaCleanupIfUnreferenced(tx, oldImageMediaId)
        return result
      })
    } else {
      updated = await prisma.service.update({
        where: { id },
        data: updateData,
        include: { imageMedia: true },
      })
    }
  } catch (error) {
    toBadRequestIfUniqueViolation(error)
  }

  return serializeService(updated)
}

export async function updateServiceActiveStatus(id, active) {
  const parsed = updateServiceActiveSchema.safeParse({ active })
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const service = await prisma.service.findUnique({
    where: { id },
  })

  if (!service) {
    throw notFound()
  }

  const updated = await prisma.service.update({
    where: { id },
    data: { active: parsed.data.active },
    include: { imageMedia: true },
  })

  return serializeService(updated)
}

export { serializeService }