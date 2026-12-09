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
    active: service.active,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
  }
}

export async function getPublicServices() {
  const services = await prisma.service.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
  })

  return services.map(serializeService)
}

export async function getPublicServiceById(id) {
  const service = await prisma.service.findFirst({
    where: { id, active: true },
  })

  if (!service) {
    throw notFound()
  }

  return serializeService(service)
}

export async function getAdminServices() {
  const services = await prisma.service.findMany({
    orderBy: { name: 'asc' },
  })

  return services.map(serializeService)
}

export async function createService(data) {
  const parsed = createServiceSchema.safeParse(data)
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0].message)
  }

  const { name, description, pricingType, fixedPrice, currency, imageMediaId, active } = parsed.data

  if (imageMediaId) {
    const media = await prisma.media.findUnique({
      where: { id: imageMediaId },
    })
    if (!media) {
      throw badRequest('Invalid imageMediaId: media record not found.')
    }
  }

  const existingService = await prisma.service.findUnique({
    where: { name: name.trim() },
  })
  if (existingService) {
    throw badRequest('A service with this name already exists.')
  }

  const service = await prisma.service.create({
    data: {
      name: name.trim(),
      description: description.trim(),
      pricingType,
      fixedPrice: fixedPrice ?? null,
      currency: currency ?? 'ETB',
      imageMediaId: imageMediaId ?? null,
      active: active ?? true,
    },
  })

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
      const media = await prisma.media.findUnique({
        where: { id: parsed.data.imageMediaId },
      })
      if (!media) {
        throw badRequest('Invalid imageMediaId: media record not found.')
      }
    }
    updateData.imageMediaId = parsed.data.imageMediaId
  }

  const updated = await prisma.service.update({
    where: { id },
    data: updateData,
  })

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
  })

  return serializeService(updated)
}

export { serializeService }