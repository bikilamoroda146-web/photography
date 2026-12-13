import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getPublicServices,
  getPublicServiceById,
  getAdminServices,
  createService,
  updateService,
  updateServiceActiveStatus,
  serializeService,
} from '../../../src/services/serviceService.js'
import { prisma } from '../../../src/lib/prisma.js'

const mockServices = [
  {
    id: 'svc-1',
    name: 'Portrait Photography',
    description: 'Professional portrait sessions.',
    pricingType: 'FIXED',
    fixedPrice: '1500.00',
    currency: 'ETB',
    imageMediaId: null,
    active: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  },
  {
    id: 'svc-2',
    name: 'Wedding Photography',
    description: 'Wedding day coverage.',
    pricingType: 'CUSTOM',
    fixedPrice: null,
    currency: 'ETB',
    imageMediaId: null,
    active: false,
    createdAt: new Date('2026-01-02'),
    updatedAt: new Date('2026-01-02'),
  },
  {
    id: 'svc-3',
    name: 'Video Production',
    description: 'Video production and editing.',
    pricingType: 'FIXED',
    fixedPrice: '5000.00',
    currency: 'ETB',
    imageMediaId: 'media-1',
    active: true,
    createdAt: new Date('2026-01-03'),
    updatedAt: new Date('2026-01-03'),
  },
]

function mockCleanupTransaction(updated, { referencedByPhoto = false } = {}) {
  const tx = {
    service: {
      update: vi.fn().mockResolvedValue(updated),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    photo: {
      findFirst: vi.fn().mockResolvedValue(referencedByPhoto ? { id: 'photo-1' } : null),
    },
    customerProfile: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    media: {
      findUnique: vi.fn().mockResolvedValue({ publicId: 'sami-photography/services/old' }),
      delete: vi.fn().mockResolvedValue({}),
    },
    mediaCleanup: {
      create: vi.fn().mockResolvedValue({}),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
  }
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback) => callback(tx))
  return tx
}

describe('serviceService.js', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('serializeService', () => {
    it('maps all fields correctly', () => {
      const service = mockServices[0]
      const result = serializeService(service)

      expect(result).toEqual({
        id: 'svc-1',
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        currency: 'ETB',
        imageMediaId: null,
        imageUrl: null,
        active: true,
        createdAt: service.createdAt,
        updatedAt: service.updatedAt,
      })
    })

    it('includes imageUrl when imageMedia relation is present', () => {
      const serviceWithMedia = {
        ...mockServices[2],
        imageMedia: { secureUrl: 'https://cloudinary.com/service.jpg' },
      }
      const result = serializeService(serviceWithMedia)

      expect(result.imageMediaId).toBe('media-1')
      expect(result.imageUrl).toBe('https://cloudinary.com/service.jpg')
    })
  })

  describe('getPublicServices', () => {
    it('returns only active services sorted by name', async () => {
      vi.spyOn(prisma.service, 'findMany').mockResolvedValue([mockServices[0], mockServices[2]])

      const result = await getPublicServices()

      expect(prisma.service.findMany).toHaveBeenCalledWith({
        where: { active: true },
        orderBy: { name: 'asc' },
        include: { imageMedia: true },
      })
      expect(result).toHaveLength(2)
      expect(result[0].name).toBe('Portrait Photography')
      expect(result[1].name).toBe('Video Production')
    })

    it('returns empty array when no active services', async () => {
      vi.spyOn(prisma.service, 'findMany').mockResolvedValue([])

      const result = await getPublicServices()

      expect(result).toEqual([])
    })
  })

  describe('getPublicServiceById', () => {
    it('returns active service by id', async () => {
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue(mockServices[0])

      const result = await getPublicServiceById('svc-1')

      expect(prisma.service.findFirst).toHaveBeenCalledWith({
        where: { id: 'svc-1', active: true },
        include: { imageMedia: true },
      })
      expect(result.id).toBe('svc-1')
    })

    it('throws notFound error when service not found or inactive', async () => {
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue(null)

      await expect(getPublicServiceById('svc-999')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Service not found',
      })
    })
  })

  describe('getAdminServices', () => {
    it('returns all services including inactive, sorted by name', async () => {
      vi.spyOn(prisma.service, 'findMany').mockResolvedValue(mockServices)

      const result = await getAdminServices()

      expect(prisma.service.findMany).toHaveBeenCalledWith({
        orderBy: { name: 'asc' },
        include: { imageMedia: true },
      })
      expect(result).toHaveLength(3)
      expect(result.map(s => s.name).sort()).toEqual(['Portrait Photography', 'Video Production', 'Wedding Photography'].sort())
    })
  })

  describe('createService', () => {
    it('creates FIXED pricing service with fixedPrice', async () => {
      const newService = { ...mockServices[0], id: 'svc-new' }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.service, 'create').mockResolvedValue(newService)

      const result = await createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        currency: 'ETB',
        active: true,
      })

      expect(prisma.service.create).toHaveBeenCalledWith({
        data: {
          name: 'Portrait Photography',
          description: 'Professional portrait sessions.',
          pricingType: 'FIXED',
          fixedPrice: '1500.00',
          currency: 'ETB',
          imageMediaId: null,
          active: true,
        },
        include: { imageMedia: true },
      })
      expect(result.id).toBe('svc-new')
      expect(result.pricingType).toBe('FIXED')
    })

    it('creates CUSTOM pricing service without fixedPrice', async () => {
      const newService = { ...mockServices[1], id: 'svc-new' }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.service, 'create').mockResolvedValue(newService)

      const result = await createService({
        name: 'Wedding Photography',
        description: 'Wedding day coverage.',
        pricingType: 'CUSTOM',
        currency: 'ETB',
      })

      expect(prisma.service.create).toHaveBeenCalledWith({
        data: {
          name: 'Wedding Photography',
          description: 'Wedding day coverage.',
          pricingType: 'CUSTOM',
          fixedPrice: null,
          currency: 'ETB',
          imageMediaId: null,
          active: true,
        },
        include: { imageMedia: true },
      })
      expect(result.pricingType).toBe('CUSTOM')
      expect(result.fixedPrice).toBeNull()
    })

    it('defaults currency to ETB when not provided', async () => {
      const newService = { ...mockServices[0], id: 'svc-new' }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.service, 'create').mockResolvedValue(newService)

      const result = await createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })

      expect(prisma.service.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currency: 'ETB' }),
        })
      )
      expect(result.currency).toBe('ETB')
    })

    it('defaults active to true when not provided', async () => {
      const newService = { ...mockServices[0], id: 'svc-new', active: true }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.service, 'create').mockResolvedValue(newService)

      const result = await createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })

      expect(result.active).toBe(true)
    })

    it('validates imageMediaId exists when provided', async () => {
      const invalidMediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue(null)

      await expect(createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
        imageMediaId: invalidMediaId,
      })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid imageMediaId: media record not found.',
      })
    })

    it('rejects service imageMediaId with wrong media kind', async () => {
      const mediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: mediaId, kind: 'photo' })

      await expect(createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'CUSTOM',
        imageMediaId: mediaId,
      })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid imageMediaId: media must be a service image.',
      })
    })

    it('rejects imageMediaId already assigned to another service', async () => {
      const mediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: mediaId, kind: 'service' })
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue({ id: 'svc-other' })

      await expect(createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'CUSTOM',
        imageMediaId: mediaId,
      })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid imageMediaId: media is already assigned to another service.',
      })
    })

    it('creates service with image and returns imageUrl', async () => {
      const mediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: mediaId, kind: 'service' })
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue(null)
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)
      vi.spyOn(prisma.service, 'create').mockResolvedValue({
        ...mockServices[2],
        id: 'svc-new',
        name: 'Portrait Photography',
        imageMediaId: mediaId,
        imageMedia: { secureUrl: 'https://cloudinary.com/service.jpg' },
      })

      const result = await createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'CUSTOM',
        imageMediaId: mediaId,
      })

      expect(prisma.service.findFirst).toHaveBeenCalledWith({
        where: { imageMediaId: mediaId },
        select: { id: true },
      })
      expect(result.imageMediaId).toBe(mediaId)
      expect(result.imageUrl).toBe('https://cloudinary.com/service.jpg')
    })

    it('rejects duplicate service name', async () => {
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(mockServices[0])

      await expect(createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
        fixedPrice: '1500.00',
      })).rejects.toMatchObject({
        statusCode: 400,
        message: 'A service with this name already exists.',
      })
    })

    it('throws validation error for missing fixedPrice with FIXED pricing', async () => {
      await expect(createService({
        name: 'Portrait Photography',
        description: 'Professional portrait sessions.',
        pricingType: 'FIXED',
      })).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('Fixed price is required'),
      })
    })

    it('throws validation error for fixedPrice with CUSTOM pricing', async () => {
      await expect(createService({
        name: 'Custom Service',
        description: 'Custom pricing.',
        pricingType: 'CUSTOM',
        fixedPrice: '1500.00',
      })).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('must not be provided'),
      })
    })
  })

  describe('updateService', () => {
    it('updates service name', async () => {
      const existing = { ...mockServices[0] }
      const updated = { ...mockServices[0], name: 'Updated Name' }
      vi.spyOn(prisma.service, 'findUnique')
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(null)
      vi.spyOn(prisma.service, 'update').mockResolvedValue(updated)

      const result = await updateService('svc-1', { name: 'Updated Name' })

      expect(prisma.service.update).toHaveBeenCalledWith({
        where: { id: 'svc-1' },
        data: { name: 'Updated Name' },
        include: { imageMedia: true },
      })
      expect(result.name).toBe('Updated Name')
    })

    it('updates description', async () => {
      const existing = { ...mockServices[0] }
      const updated = { ...mockServices[0], description: 'New description.' }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.service, 'update').mockResolvedValue(updated)

      const result = await updateService('svc-1', { description: 'New description.' })

      expect(result.description).toBe('New description.')
    })

    it('updates pricingType from FIXED to CUSTOM and clears fixedPrice', async () => {
      const existing = { ...mockServices[0] }
      const updated = { ...mockServices[0], pricingType: 'CUSTOM', fixedPrice: null }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.service, 'update').mockResolvedValue(updated)

      const result = await updateService('svc-1', { pricingType: 'CUSTOM' })

      expect(prisma.service.update).toHaveBeenCalledWith({
        where: { id: 'svc-1' },
        data: { pricingType: 'CUSTOM', fixedPrice: null },
        include: { imageMedia: true },
      })
      expect(result.pricingType).toBe('CUSTOM')
      expect(result.fixedPrice).toBeNull()
    })

    it('updates fixedPrice', async () => {
      const existing = { ...mockServices[0] }
      const updated = { ...mockServices[0], fixedPrice: '2000.00' }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.service, 'update').mockResolvedValue(updated)

      const result = await updateService('svc-1', { fixedPrice: '2000.00' })

      expect(prisma.service.update).toHaveBeenCalledWith({
        where: { id: 'svc-1' },
        data: { fixedPrice: '2000.00' },
        include: { imageMedia: true },
      })
      expect(result.fixedPrice).toBe('2000.00')
    })

    it('validates imageMediaId when provided', async () => {
      const existing = { ...mockServices[0] }
      const invalidMediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue(null)

      await expect(updateService('svc-1', { imageMediaId: invalidMediaId })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid imageMediaId: media record not found.',
      })
    })

    it('allows clearing imageMediaId with null and enqueues cleanup for old media', async () => {
      const existing = { ...mockServices[2] }
      const updated = { ...mockServices[2], imageMediaId: null, imageMedia: null }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      const tx = mockCleanupTransaction(updated)

      const result = await updateService('svc-3', { imageMediaId: null })

      expect(tx.service.update).toHaveBeenCalledWith({
        where: { id: 'svc-3' },
        data: { imageMediaId: null },
        include: { imageMedia: true },
      })
      expect(tx.mediaCleanup.create).toHaveBeenCalledWith({
        data: {
          mediaId: 'media-1',
          publicId: 'sami-photography/services/old',
          status: 'PENDING',
          nextRetryAt: expect.any(Date),
        },
      })
      expect(tx.media.delete).toHaveBeenCalledWith({ where: { id: 'media-1' } })
      expect(result.imageMediaId).toBeNull()
      expect(result.imageUrl).toBeNull()
    })

    it('replacing an image enqueues cleanup for the old unreferenced media', async () => {
      const newMediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      const existing = { ...mockServices[2] }
      const updated = {
        ...mockServices[2],
        imageMediaId: newMediaId,
        imageMedia: { secureUrl: 'https://cloudinary.com/new.jpg' },
      }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: newMediaId, kind: 'service' })
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue(null)
      const tx = mockCleanupTransaction(updated)

      const result = await updateService('svc-3', { imageMediaId: newMediaId })

      expect(tx.mediaCleanup.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ mediaId: 'media-1', status: 'PENDING' }),
      })
      expect(tx.media.delete).toHaveBeenCalledWith({ where: { id: 'media-1' } })
      expect(result.imageMediaId).toBe(newMediaId)
      expect(result.imageUrl).toBe('https://cloudinary.com/new.jpg')
    })

    it('does not clean up old media still referenced by another record', async () => {
      const newMediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      const existing = { ...mockServices[2] }
      const updated = { ...mockServices[2], imageMediaId: newMediaId }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: newMediaId, kind: 'service' })
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue(null)
      const tx = mockCleanupTransaction(updated, { referencedByPhoto: true })

      const result = await updateService('svc-3', { imageMediaId: newMediaId })

      expect(tx.mediaCleanup.create).not.toHaveBeenCalled()
      expect(tx.media.delete).not.toHaveBeenCalled()
      expect(result.imageMediaId).toBe(newMediaId)
    })

    it('rejects update with wrong media kind', async () => {
      const existing = { ...mockServices[0] }
      const mediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: mediaId, kind: 'avatar' })

      await expect(updateService('svc-1', { imageMediaId: mediaId })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid imageMediaId: media must be a service image.',
      })
    })

    it('rejects update with media assigned to another service', async () => {
      const existing = { ...mockServices[0] }
      const mediaId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.media, 'findUnique').mockResolvedValue({ id: mediaId, kind: 'service' })
      vi.spyOn(prisma.service, 'findFirst').mockResolvedValue({ id: 'svc-other' })

      await expect(updateService('svc-1', { imageMediaId: mediaId })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid imageMediaId: media is already assigned to another service.',
      })
      expect(prisma.service.findFirst).toHaveBeenCalledWith({
        where: { imageMediaId: mediaId, id: { not: 'svc-1' } },
        select: { id: true },
      })
    })

    it('rejects duplicate name on update', async () => {
      const existing = { ...mockServices[0] }
      vi.spyOn(prisma.service, 'findUnique')
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(mockServices[1])

      await expect(updateService('svc-1', { name: 'Wedding Photography' })).rejects.toMatchObject({
        statusCode: 400,
        message: 'A service with this name already exists.',
      })
    })

    it('throws notFound when service does not exist', async () => {
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)

      await expect(updateService('svc-999', { name: 'New Name' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Service not found',
      })
    })

    it('throws validation error for empty update object', async () => {
      await expect(updateService('svc-1', {})).rejects.toMatchObject({
        statusCode: 400,
        message: 'At least one field must be provided for update.',
      })
    })

    it('throws validation error for FIXED pricingType without fixedPrice', async () => {
      const existing = { ...mockServices[1] } // CUSTOM service
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)

      await expect(updateService('svc-2', { pricingType: 'FIXED' })).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('Fixed price is required'),
      })
    })

    it('throws validation error for CUSTOM pricingType with fixedPrice', async () => {
      const existing = { ...mockServices[0] } // FIXED service
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)

      await expect(updateService('svc-1', { pricingType: 'CUSTOM', fixedPrice: '1500.00' })).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('must not be provided'),
      })
    })
  })

  describe('updateServiceActiveStatus', () => {
    it('activates an inactive service', async () => {
      const existing = { ...mockServices[1], active: false }
      const updated = { ...mockServices[1], active: true }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.service, 'update').mockResolvedValue(updated)

      const result = await updateServiceActiveStatus('svc-2', true)

      expect(prisma.service.update).toHaveBeenCalledWith({
        where: { id: 'svc-2' },
        data: { active: true },
        include: { imageMedia: true },
      })
      expect(result.active).toBe(true)
    })

    it('deactivates an active service', async () => {
      const existing = { ...mockServices[0] }
      const updated = { ...mockServices[0], active: false }
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(existing)
      vi.spyOn(prisma.service, 'update').mockResolvedValue(updated)

      const result = await updateServiceActiveStatus('svc-1', false)

      expect(result.active).toBe(false)
    })

    it('throws notFound when service does not exist', async () => {
      vi.spyOn(prisma.service, 'findUnique').mockResolvedValue(null)

      await expect(updateServiceActiveStatus('svc-999', true)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Service not found',
      })
    })

    it('throws validation error for non-boolean active', async () => {
      await expect(updateServiceActiveStatus('svc-1', 'true')).rejects.toMatchObject({
        statusCode: 400,
      })
    })
  })
})