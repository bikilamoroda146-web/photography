import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/lib/prisma.js', () => {
  const mockPrisma = {
    customerProfile: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    media: {
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
  }
  return { prisma: mockPrisma }
})

import {
  getProfile,
  updateProfile,
  linkAvatar,
  unlinkAvatar,
  getOrCreateProfile,
} from '../../../src/services/customerProfileService.js'
import { prisma } from '../../../src/lib/prisma.js'

beforeEach(() => {
  vi.resetAllMocks()
})

describe('customerProfileService.js', () => {
  describe('getProfile', () => {
    it('returns null when no profile exists', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue(null)

      const result = await getProfile('user-123')

      expect(result).toBeNull()
      expect(prisma.customerProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        include: { avatar: true },
      })
    })

    it('returns safe profile fields when profile exists', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        name: 'Test User',
        phone: '555-1234',
        avatarMediaId: null,
        avatar: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      })

      const result = await getProfile('user-123')

      expect(result).toEqual({
        id: 'profile-1',
        name: 'Test User',
        phone: '555-1234',
        avatarMediaId: null,
        avatarUrl: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      })
    })

    it('returns avatarUrl when avatar media exists', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        name: 'Test User',
        phone: '555-1234',
        avatarMediaId: 'media-123',
        avatar: {
          id: 'media-123',
          publicId: 'avatars/test',
          url: 'http://res.cloudinary.com/test/image/upload/v123/avatar.jpg',
          secureUrl: 'https://res.cloudinary.com/test/image/upload/v123/avatar.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 1024,
          width: 512,
          height: 512,
          kind: 'avatar',
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      })

      const result = await getProfile('user-123')

      expect(result.avatarUrl).toBe('https://res.cloudinary.com/test/image/upload/v123/avatar.jpg')
      expect(result.avatarMediaId).toBe('media-123')
    })
  })

  describe('getOrCreateProfile', () => {
    it('creates a profile when none exists', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue(null)
      prisma.customerProfile.create.mockResolvedValue({
        id: 'profile-new',
        userId: 'user-123',
        name: '',
        phone: '',
        avatarMediaId: null,
        updatedAt: new Date(),
      })

      const result = await getOrCreateProfile('user-123')

      expect(prisma.customerProfile.create).toHaveBeenCalledWith({
        data: { userId: 'user-123', name: '', phone: '' },
      })
      expect(result.id).toBe('profile-new')
    })

    it('returns existing profile without creating', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-existing',
        userId: 'user-123',
        name: 'Existing',
        phone: '555',
      })

      const result = await getOrCreateProfile('user-123')

      expect(prisma.customerProfile.create).not.toHaveBeenCalled()
      expect(result.id).toBe('profile-existing')
    })
  })

  describe('updateProfile', () => {
    it('updates name and phone on existing profile', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1', userId: 'user-123', name: 'Old', phone: '555-old',
      })
      prisma.customerProfile.update.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        name: 'New Name',
        phone: '555-new',
        avatarMediaId: null,
        updatedAt: new Date(),
      })

      const result = await updateProfile('user-123', { name: 'New Name', phone: '555-new' })

      expect(prisma.customerProfile.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { name: 'New Name', phone: '555-new' },
      })
      expect(result.name).toBe('New Name')
      expect(result.phone).toBe('555-new')
    })

    it('creates profile when none exists', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue(null)
      prisma.customerProfile.create.mockResolvedValue({
        id: 'profile-new',
        userId: 'user-123',
        name: 'New',
        phone: '555',
      })
      prisma.customerProfile.update.mockResolvedValue({
        id: 'profile-new',
        userId: 'user-123',
        name: 'New',
        phone: '555',
        avatarMediaId: null,
        updatedAt: new Date(),
      })

      const result = await updateProfile('user-123', { name: 'New', phone: '555' })

      expect(prisma.customerProfile.create).toHaveBeenCalled()
      expect(result.name).toBe('New')
    })

    it('defaults empty phone to empty string', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1', userId: 'user-123', name: 'Test', phone: '',
      })
      prisma.customerProfile.update.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        name: 'Test',
        phone: '',
        avatarMediaId: null,
        updatedAt: new Date(),
      })

      const result = await updateProfile('user-123', { name: 'Test', phone: '' })

      expect(prisma.customerProfile.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { name: 'Test', phone: '' },
      })
      expect(result.phone).toBe('')
    })

    it('updates only name when phone is not provided', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1', userId: 'user-123', name: 'Old', phone: '555',
      })
      prisma.customerProfile.update.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        name: 'New Name',
        phone: '555',
        avatarMediaId: null,
        updatedAt: new Date(),
      })

      await updateProfile('user-123', { name: 'New Name' })

      expect(prisma.customerProfile.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { name: 'New Name' },
      })
    })
  })

  describe('linkAvatar', () => {
    it('links avatar media to profile', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1', userId: 'user-123', name: 'Test', phone: '',
      })
      prisma.customerProfile.update.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        name: 'Test',
        phone: '',
        avatarMediaId: 'media-123',
        updatedAt: new Date(),
      })

      const result = await linkAvatar('user-123', 'media-123')

      expect(prisma.customerProfile.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { avatarMediaId: 'media-123' },
      })
      expect(result.avatarMediaId).toBe('media-123')
    })
  })

  describe('unlinkAvatar', () => {
    it('unlinks avatar from profile', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1', userId: 'user-123', avatarMediaId: 'media-123',
      })
      prisma.customerProfile.update.mockResolvedValue({
        id: 'profile-1',
        userId: 'user-123',
        avatarMediaId: null,
        updatedAt: new Date(),
      })

      const result = await unlinkAvatar('user-123')

      expect(prisma.customerProfile.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { avatarMediaId: null },
      })
      expect(result.avatarMediaId).toBeNull()
    })

    it('returns null avatarMediaId when no profile exists', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue(null)

      const result = await unlinkAvatar('user-123')

      expect(prisma.customerProfile.update).not.toHaveBeenCalled()
      expect(result.avatarMediaId).toBeNull()
    })

    it('returns null avatarMediaId when profile has no avatar', async () => {
      prisma.customerProfile.findUnique.mockResolvedValue({
        id: 'profile-1', userId: 'user-123', avatarMediaId: null,
      })

      const result = await unlinkAvatar('user-123')

      expect(prisma.customerProfile.update).not.toHaveBeenCalled()
      expect(result.avatarMediaId).toBeNull()
    })
  })
})
