import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  getPublicPortfolioProjects,
  getAdminPortfolioProjects,
  getAdminPortfolioProjectById,
  createPortfolioProject,
  updatePortfolioProject,
  updatePortfolioPublishedStatus,
  bulkUpdatePortfolioPublishedStatus,
  deletePortfolioProject,
  serializePortfolioProject,
} from '../../../src/services/portfolioService.js'
import { prisma } from '../../../src/lib/prisma.js'

vi.mock('../../../src/lib/prisma.js', () => ({
  prisma: {
    photo: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    media: {
      findUnique: vi.fn(),
      delete: vi.fn(),
    },
    mediaCleanup: {
      create: vi.fn(),
    },
    customerProfile: {
      findFirst: vi.fn(),
    },
    service: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
    $queryRaw: vi.fn().mockResolvedValue([]),
  },
}))

import { prisma as mockedPrisma } from '../../../src/lib/prisma.js'

const mockProjects = [
  {
    id: 'photo-1',
    title: 'Published Project',
    description: 'A beautiful portrait session.',
    category: 'Portraits',
    mediaId: 'media-1',
    published: true,
    featured: false,
    createdAt: new Date('2026-02-01'),
    updatedAt: new Date('2026-02-01'),
  },
  {
    id: 'photo-2',
    title: 'Draft Project',
    description: 'Wedding day coverage.',
    category: 'Weddings',
    mediaId: 'media-2',
    published: false,
    featured: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  },
  {
    id: 'photo-3',
    title: 'Featured Project',
    description: 'Video production and editing.',
    category: 'Commercial',
    mediaId: 'media-2',
    published: true,
    featured: true,
    createdAt: new Date('2026-03-01'),
    updatedAt: new Date('2026-03-01'),
  },
]

describe('portfolioService.js', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  describe('serializePortfolioProject', () => {
    it('maps all fields correctly', () => {
      const project = mockProjects[0]
      const result = serializePortfolioProject(project)

      expect(result).toEqual({
        id: 'photo-1',
        title: 'Published Project',
        description: 'A beautiful portrait session.',
        category: 'Portraits',
        mediaId: 'media-1',
        imageUrl: null,
        published: true,
        featured: false,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
      })
    })

    it('includes imageUrl when media relation is present', () => {
      const projectWithMedia = {
        ...mockProjects[0],
        media: { secureUrl: 'https://cloudinary.com/image.jpg' },
      }
      const result = serializePortfolioProject(projectWithMedia)

      expect(result.imageUrl).toBe('https://cloudinary.com/image.jpg')
    })
  })

  describe('getPublicPortfolioProjects', () => {
    it('returns only published projects ordered by createdAt desc', async () => {
      mockedPrisma.photo.findMany.mockResolvedValue([
        { ...mockProjects[2], media: null },
        { ...mockProjects[0], media: null },
      ])

      const result = await getPublicPortfolioProjects()

      expect(mockedPrisma.photo.findMany).toHaveBeenCalledWith({
        where: { published: true },
        orderBy: { createdAt: 'desc' },
        include: { media: true },
      })
      expect(result).toHaveLength(2)
      expect(result[0].title).toBe('Featured Project')
      expect(result[1].title).toBe('Published Project')
    })

    it('returns empty array when no published projects', async () => {
      mockedPrisma.photo.findMany.mockResolvedValue([])

      const result = await getPublicPortfolioProjects()

      expect(result).toEqual([])
    })

    it('includes imageUrl from media relation', async () => {
      mockedPrisma.photo.findMany.mockResolvedValue([
        { ...mockProjects[0], media: { secureUrl: 'https://cloudinary.com/photo1.jpg' } },
        { ...mockProjects[2], media: null },
      ])

      const result = await getPublicPortfolioProjects()

      expect(result[0].imageUrl).toBe('https://cloudinary.com/photo1.jpg')
      expect(result[1].imageUrl).toBeNull()
    })
  })

  describe('getAdminPortfolioProjects', () => {
    it('returns all projects including unpublished, ordered by createdAt desc', async () => {
      mockedPrisma.photo.findMany.mockResolvedValue(mockProjects.map(p => ({ ...p, media: null })))

      const result = await getAdminPortfolioProjects()

      expect(mockedPrisma.photo.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
        include: { media: true },
      })
      expect(result).toHaveLength(3)
    })
  })

  describe('getAdminPortfolioProjectById', () => {
    it('returns project by id', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue({ ...mockProjects[0], media: null })

      const result = await getAdminPortfolioProjectById('photo-1')

      expect(mockedPrisma.photo.findUnique).toHaveBeenCalledWith({ where: { id: 'photo-1' }, include: { media: true } })
      expect(result.id).toBe('photo-1')
    })

    it('throws notFound error when project not found', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(null)

      await expect(getAdminPortfolioProjectById('nonexistent')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Portfolio project not found',
      })
    })
  })

  describe('createPortfolioProject', () => {
    const validData = {
      title: 'New Project',
      category: 'Portraits',
      description: 'A beautiful portrait session.',
      mediaId: '550e8400-e29b-41d4-a716-446655440000',
      published: false,
      featured: false,
    }

    it('creates a portfolio project with mediaId', async () => {
      mockedPrisma.media.findUnique.mockResolvedValue({ id: validData.mediaId, kind: 'photo' })
      mockedPrisma.photo.create.mockResolvedValue({
        id: 'photo-new', ...validData, createdAt: new Date(), updatedAt: new Date(), media: { secureUrl: 'https://cloudinary.com/new.jpg' },
      })

      const result = await createPortfolioProject(validData)

      expect(mockedPrisma.media.findUnique).toHaveBeenCalledWith({ where: { id: validData.mediaId } })
      expect(mockedPrisma.photo.create).toHaveBeenCalledWith({
        data: {
          title: 'New Project',
          description: 'A beautiful portrait session.',
          category: 'Portraits',
          mediaId: validData.mediaId,
          published: false,
          featured: false,
        },
        include: { media: true },
      })
      expect(result.id).toBe('photo-new')
      expect(result.imageUrl).toBe('https://cloudinary.com/new.jpg')
    })

    it('throws 400 for missing mediaId', async () => {
      await expect(createPortfolioProject({ ...validData, mediaId: undefined })).rejects.toMatchObject({
        statusCode: 400,
      })
    })

    it('throws 400 for null mediaId', async () => {
      await expect(createPortfolioProject({ ...validData, mediaId: null })).rejects.toMatchObject({
        statusCode: 400,
      })
    })

    it('throws 400 for invalid mediaId (not found)', async () => {
      mockedPrisma.media.findUnique.mockResolvedValue(null)

      await expect(createPortfolioProject(validData)).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid mediaId: media record not found.',
      })
    })

    it('throws 400 for invalid mediaId (wrong kind)', async () => {
      mockedPrisma.media.findUnique.mockResolvedValue({ id: validData.mediaId, kind: 'avatar' })

      await expect(createPortfolioProject(validData)).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid mediaId: media must be a photo.',
      })
    })

    it('throws 400 for validation errors', async () => {
      await expect(createPortfolioProject({ ...validData, title: '' })).rejects.toMatchObject({
        statusCode: 400,
      })
    })
  })

  describe('updatePortfolioProject', () => {
    const existingProject = {
      id: 'photo-1', title: 'Old Title', category: 'Portraits', published: true, featured: false, mediaId: 'media-1', description: 'Old desc', createdAt: new Date(), updatedAt: new Date(),
    }

    it('updates project title', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(existingProject)
      mockedPrisma.photo.update.mockResolvedValue({
        ...existingProject, title: 'New Title', updatedAt: new Date(), media: null,
      })

      const result = await updatePortfolioProject('photo-1', { title: 'New Title' })

      expect(mockedPrisma.photo.update).toHaveBeenCalledWith({
        where: { id: 'photo-1' },
        data: { title: 'New Title' },
        include: { media: true },
      })
      expect(result.title).toBe('New Title')
    })

    it('updates project with mediaId', async () => {
      const newMediaId = '550e8400-e29b-41d4-a716-446655440001'
      mockedPrisma.photo.findUnique.mockResolvedValue(existingProject)
      mockedPrisma.media.findUnique.mockResolvedValue({ id: newMediaId, kind: 'photo' })
      mockedPrisma.photo.update.mockResolvedValue({
        ...existingProject, mediaId: newMediaId, updatedAt: new Date(), media: { secureUrl: 'https://cloudinary.com/updated.jpg' },
      })

      const result = await updatePortfolioProject('photo-1', { mediaId: newMediaId })

      expect(mockedPrisma.media.findUnique).toHaveBeenCalledWith({ where: { id: newMediaId } })
      expect(result.mediaId).toBe(newMediaId)
      expect(result.imageUrl).toBe('https://cloudinary.com/updated.jpg')
    })

    it('throws 400 for null mediaId', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(existingProject)

      await expect(updatePortfolioProject('photo-1', { mediaId: null })).rejects.toMatchObject({
        statusCode: 400,
      })
    })

    it('throws 400 for empty update', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(existingProject)

      await expect(updatePortfolioProject('photo-1', {})).rejects.toMatchObject({
        statusCode: 400,
      })
    })

    it('throws 404 when project not found', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(null)

      await expect(updatePortfolioProject('nonexistent', { title: 'Test' })).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it('throws 400 for invalid mediaId', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(existingProject)
      mockedPrisma.media.findUnique.mockResolvedValue(null)

      await expect(updatePortfolioProject('photo-1', { mediaId: 'invalid' })).rejects.toMatchObject({
        statusCode: 400,
      })
    })
  })

  describe('updatePortfolioPublishedStatus', () => {
    const existingProject = {
      id: 'photo-1', title: 'Test', category: 'Portraits', published: false, featured: false, mediaId: 'media-1', description: 'Desc', createdAt: new Date(), updatedAt: new Date(),
    }

    it('publishes a project', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(existingProject)
      mockedPrisma.photo.update.mockResolvedValue({
        ...existingProject, published: true, updatedAt: new Date(), media: null,
      })

      const result = await updatePortfolioPublishedStatus('photo-1', true)

      expect(mockedPrisma.photo.update).toHaveBeenCalledWith({
        where: { id: 'photo-1' },
        data: { published: true },
        include: { media: true },
      })
      expect(result.published).toBe(true)
    })

    it('unpublishes a project', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue({ ...existingProject, published: true })
      mockedPrisma.photo.update.mockResolvedValue({
        ...existingProject, published: false, updatedAt: new Date(), media: null,
      })

      const result = await updatePortfolioPublishedStatus('photo-1', false)

      expect(result.published).toBe(false)
    })

    it('throws 404 when project not found', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(null)

      await expect(updatePortfolioPublishedStatus('nonexistent', true)).rejects.toMatchObject({
        statusCode: 404,
      })
    })
  })

  describe('bulkUpdatePortfolioPublishedStatus', () => {
    function mockTransaction({ candidates = [], updatedCount = 0 } = {}) {
      const tx = {
        photo: {
          findMany: vi.fn().mockResolvedValue(candidates),
          updateMany: vi.fn().mockResolvedValue({ count: updatedCount }),
        },
      }
      mockedPrisma.$transaction.mockImplementation(async (callback) => callback(tx))
      return tx
    }

    it('publishes only eligible unpublished projects and returns accurate count', async () => {
      const tx = mockTransaction({
        candidates: [
          { id: 'photo-2', media: { secureUrl: 'https://cloudinary.com/2.jpg' } },
          { id: 'photo-4', media: { secureUrl: 'https://cloudinary.com/4.jpg' } },
          { id: 'photo-5', media: { secureUrl: '' } },
          { id: 'photo-6', media: null },
        ],
        updatedCount: 2,
      })

      const result = await bulkUpdatePortfolioPublishedStatus(true)

      expect(result).toEqual({ updated: 2, published: true })
      expect(tx.photo.findMany).toHaveBeenCalledWith({
        where: { published: false, media: { kind: 'photo' } },
        select: { id: true, media: { select: { secureUrl: true } } },
      })
      expect(tx.photo.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['photo-2', 'photo-4'] }, published: false },
        data: { published: true },
      })
    })

    it('returns 0 and does not update when no eligible unpublished projects exist', async () => {
      const tx = mockTransaction({ candidates: [], updatedCount: 0 })

      const result = await bulkUpdatePortfolioPublishedStatus(true)

      expect(result).toEqual({ updated: 0, published: true })
      expect(tx.photo.updateMany).not.toHaveBeenCalled()
    })

    it('is idempotent: a repeat publish request updates nothing more', async () => {
      const tx = mockTransaction({
        candidates: [{ id: 'photo-2', media: { secureUrl: 'https://cloudinary.com/2.jpg' } }],
        updatedCount: 1,
      })

      const first = await bulkUpdatePortfolioPublishedStatus(true)
      tx.photo.findMany.mockResolvedValue([])
      const second = await bulkUpdatePortfolioPublishedStatus(true)

      expect(first).toEqual({ updated: 1, published: true })
      expect(second).toEqual({ updated: 0, published: true })
      expect(tx.photo.updateMany).toHaveBeenCalledTimes(1)
    })

    it('unpublishes all currently published projects and returns accurate count', async () => {
      const tx = mockTransaction({ updatedCount: 3 })

      const result = await bulkUpdatePortfolioPublishedStatus(false)

      expect(result).toEqual({ updated: 3, published: false })
      expect(tx.photo.updateMany).toHaveBeenCalledWith({
        where: { published: true },
        data: { published: false },
      })
      expect(tx.photo.findMany).not.toHaveBeenCalled()
    })

    it('returns 0 when unpublishing an empty portfolio', async () => {
      mockTransaction({ updatedCount: 0 })

      const result = await bulkUpdatePortfolioPublishedStatus(false)

      expect(result).toEqual({ updated: 0, published: false })
    })

    it('rejects invalid published values', async () => {
      await expect(bulkUpdatePortfolioPublishedStatus('true')).rejects.toMatchObject({ statusCode: 400 })
      await expect(bulkUpdatePortfolioPublishedStatus()).rejects.toMatchObject({ statusCode: 400 })
    })

    it('propagates database errors', async () => {
      mockedPrisma.$transaction.mockRejectedValue(new Error('Database error'))

      await expect(bulkUpdatePortfolioPublishedStatus(true)).rejects.toThrow('Database error')
      await expect(bulkUpdatePortfolioPublishedStatus(false)).rejects.toThrow('Database error')
    })
  })

  describe('deletePortfolioProject', () => {
    const mediaRecord = {
      id: 'media-1',
      publicId: 'test-public-id',
      secureUrl: 'https://cloudinary.com/test.jpg',
    }

    it('deletes a project without media', async () => {
      const projectWithoutMedia = {
        id: 'photo-1', title: 'Test', category: 'Portraits', published: true, featured: false, mediaId: 'media-1', description: 'Desc', createdAt: new Date(), updatedAt: new Date(), media: null,
      }
      mockedPrisma.photo.findUnique.mockResolvedValue(projectWithoutMedia)
      mockedPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          photo: { delete: vi.fn().mockResolvedValue({}) },
          media: { delete: vi.fn().mockResolvedValue({}) },
          mediaCleanup: { create: vi.fn().mockResolvedValue({}) },
          customerProfile: { findFirst: vi.fn().mockResolvedValue(null) },
          service: { findFirst: vi.fn().mockResolvedValue(null) },
        }
        return callback(tx)
      })

      const result = await deletePortfolioProject('photo-1')

      expect(result).toEqual({ ok: true, message: 'Portfolio project deleted.' })
      expect(mockedPrisma.mediaCleanup.create).not.toHaveBeenCalled()
    })

    it('deletes a project and creates cleanup record when media not referenced', async () => {
      const projectWithMedia = {
        id: 'photo-1', title: 'Test', category: 'Portraits', published: true, featured: false, mediaId: 'media-1', description: 'Desc', createdAt: new Date(), updatedAt: new Date(), media: mediaRecord,
      }
      mockedPrisma.photo.findUnique.mockResolvedValue(projectWithMedia)
      mockedPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          photo: { delete: mockedPrisma.photo.delete },
          media: { delete: mockedPrisma.media.delete },
          mediaCleanup: { create: mockedPrisma.mediaCleanup.create },
          customerProfile: { findFirst: mockedPrisma.customerProfile.findFirst },
          service: { findFirst: mockedPrisma.service.findFirst },
          $queryRaw: vi.fn().mockResolvedValue([]),
        }
        mockedPrisma.customerProfile.findFirst.mockResolvedValue(null)
        mockedPrisma.service.findFirst.mockResolvedValue(null)
        return callback(tx)
      })

      const result = await deletePortfolioProject('photo-1')

      expect(result).toEqual({ ok: true, message: 'Portfolio project deleted.' })
      expect(mockedPrisma.mediaCleanup.create).toHaveBeenCalledWith({
        data: {
          mediaId: 'media-1',
          publicId: 'test-public-id',
          status: 'PENDING',
          nextRetryAt: expect.any(Date),
        },
      })
      expect(mockedPrisma.media.delete).toHaveBeenCalledWith({ where: { id: 'media-1' } })
    })

    it('deletes a project but preserves media when referenced by CustomerProfile', async () => {
      const projectWithMedia = {
        id: 'photo-1', title: 'Test', category: 'Portraits', published: true, featured: false, mediaId: 'media-1', description: 'Desc', createdAt: new Date(), updatedAt: new Date(), media: mediaRecord,
      }
      mockedPrisma.photo.findUnique.mockResolvedValue(projectWithMedia)
      mockedPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          photo: { delete: mockedPrisma.photo.delete },
          media: { delete: mockedPrisma.media.delete },
          mediaCleanup: { create: mockedPrisma.mediaCleanup.create },
          customerProfile: { findFirst: mockedPrisma.customerProfile.findFirst },
          service: { findFirst: mockedPrisma.service.findFirst },
          $queryRaw: vi.fn().mockResolvedValue([]),
        }
        mockedPrisma.customerProfile.findFirst.mockResolvedValue({ id: 'profile-1' })
        mockedPrisma.service.findFirst.mockResolvedValue(null)
        return callback(tx)
      })

      const result = await deletePortfolioProject('photo-1')

      expect(result).toEqual({ ok: true, message: 'Portfolio project deleted.' })
      expect(mockedPrisma.mediaCleanup.create).not.toHaveBeenCalled()
      expect(mockedPrisma.media.delete).not.toHaveBeenCalled()
    })

    it('deletes a project but preserves media when referenced by Service', async () => {
      const projectWithMedia = {
        id: 'photo-1', title: 'Test', category: 'Portraits', published: true, featured: false, mediaId: 'media-1', description: 'Desc', createdAt: new Date(), updatedAt: new Date(), media: mediaRecord,
      }
      mockedPrisma.photo.findUnique.mockResolvedValue(projectWithMedia)
      mockedPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          photo: { delete: mockedPrisma.photo.delete },
          media: { delete: mockedPrisma.media.delete },
          mediaCleanup: { create: mockedPrisma.mediaCleanup.create },
          customerProfile: { findFirst: mockedPrisma.customerProfile.findFirst },
          service: { findFirst: mockedPrisma.service.findFirst },
          $queryRaw: vi.fn().mockResolvedValue([]),
        }
        mockedPrisma.customerProfile.findFirst.mockResolvedValue(null)
        mockedPrisma.service.findFirst.mockResolvedValue({ id: 'service-1' })
        return callback(tx)
      })

      const result = await deletePortfolioProject('photo-1')

      expect(result).toEqual({ ok: true, message: 'Portfolio project deleted.' })
      expect(mockedPrisma.mediaCleanup.create).not.toHaveBeenCalled()
      expect(mockedPrisma.media.delete).not.toHaveBeenCalled()
    })

    it('throws 404 when project not found', async () => {
      mockedPrisma.photo.findUnique.mockResolvedValue(null)

      await expect(deletePortfolioProject('nonexistent')).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it('handles database failure during deletion', async () => {
      const projectWithoutMedia = {
        id: 'photo-1', title: 'Test', category: 'Portraits', published: true, featured: false, mediaId: 'media-1', description: 'Desc', createdAt: new Date(), updatedAt: new Date(), media: null,
      }
      mockedPrisma.photo.findUnique.mockResolvedValue(projectWithoutMedia)
      mockedPrisma.$transaction.mockRejectedValue(new Error('Database error'))

      await expect(deletePortfolioProject('photo-1')).rejects.toThrow('Database error')
    })
  })
})