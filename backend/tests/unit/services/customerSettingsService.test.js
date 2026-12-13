import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/lib/prisma.js', () => {
  const mockPrisma = {
    customerSettings: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  }
  return { prisma: mockPrisma }
})

import {
  getSettings,
  updateSettings,
  getOrCreateSettings,
} from '../../../src/services/customerSettingsService.js'
import { prisma } from '../../../src/lib/prisma.js'

beforeEach(() => {
  vi.resetAllMocks()
})

describe('customerSettingsService.js', () => {
  describe('getSettings', () => {
    it('returns default settings when none exist', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue(null)

      const result = await getSettings('user-123')

      expect(result).toEqual({
        emailNotifications: true,
        smsNotifications: false,
      })
    })

    it('returns stored settings when they exist', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue({
        userId: 'user-123',
        emailNotifications: false,
        smsNotifications: true,
      })

      const result = await getSettings('user-123')

      expect(result).toEqual({
        emailNotifications: false,
        smsNotifications: true,
      })
    })
  })

  describe('getOrCreateSettings', () => {
    it('creates settings with defaults when none exist', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue(null)
      prisma.customerSettings.create.mockResolvedValue({
        id: 'settings-1',
        userId: 'user-123',
        emailNotifications: true,
        smsNotifications: false,
      })

      const result = await getOrCreateSettings('user-123')

      expect(prisma.customerSettings.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-123',
          emailNotifications: true,
          smsNotifications: false,
        },
      })
      expect(result.emailNotifications).toBe(true)
      expect(result.smsNotifications).toBe(false)
    })

    it('returns existing settings without creating', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue({
        id: 'settings-existing',
        userId: 'user-123',
        emailNotifications: false,
        smsNotifications: true,
      })

      const result = await getOrCreateSettings('user-123')

      expect(prisma.customerSettings.create).not.toHaveBeenCalled()
      expect(result.emailNotifications).toBe(false)
    })
  })

  describe('updateSettings', () => {
    it('updates both preferences', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue({
        id: 'settings-1', userId: 'user-123', emailNotifications: true, smsNotifications: false,
      })
      prisma.customerSettings.update.mockResolvedValue({
        id: 'settings-1',
        userId: 'user-123',
        emailNotifications: false,
        smsNotifications: true,
      })

      const result = await updateSettings('user-123', {
        emailNotifications: false,
        smsNotifications: true,
      })

      expect(prisma.customerSettings.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { emailNotifications: false, smsNotifications: true },
      })
      expect(result.emailNotifications).toBe(false)
      expect(result.smsNotifications).toBe(true)
    })

    it('updates only emailNotifications', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue({
        id: 'settings-1', userId: 'user-123', emailNotifications: true, smsNotifications: false,
      })
      prisma.customerSettings.update.mockResolvedValue({
        id: 'settings-1',
        userId: 'user-123',
        emailNotifications: false,
        smsNotifications: false,
      })

      const result = await updateSettings('user-123', { emailNotifications: false })

      expect(prisma.customerSettings.update).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        data: { emailNotifications: false },
      })
      expect(result.emailNotifications).toBe(false)
      expect(result.smsNotifications).toBe(false)
    })

    it('creates settings when none exist', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue(null)
      prisma.customerSettings.create.mockResolvedValue({
        id: 'settings-new',
        userId: 'user-123',
        emailNotifications: true,
        smsNotifications: false,
      })
      prisma.customerSettings.update.mockResolvedValue({
        id: 'settings-new',
        userId: 'user-123',
        emailNotifications: false,
        smsNotifications: false,
      })

      const result = await updateSettings('user-123', { emailNotifications: false })

      expect(prisma.customerSettings.create).toHaveBeenCalled()
      expect(result.emailNotifications).toBe(false)
    })

    it('returns current settings when no fields provided', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue({
        id: 'settings-1', userId: 'user-123', emailNotifications: true, smsNotifications: false,
      })

      const result = await updateSettings('user-123', {})

      expect(prisma.customerSettings.update).not.toHaveBeenCalled()
      expect(result).toEqual({ emailNotifications: true, smsNotifications: false })
    })

    it('ignores non-boolean values', async () => {
      prisma.customerSettings.findUnique.mockResolvedValue({
        id: 'settings-1', userId: 'user-123', emailNotifications: true, smsNotifications: false,
      })
      prisma.customerSettings.update.mockResolvedValue({
        id: 'settings-1',
        userId: 'user-123',
        emailNotifications: true,
        smsNotifications: false,
      })

      const result = await updateSettings('user-123', {
        emailNotifications: 'not-a-boolean',
        smsNotifications: 1,
      })

      expect(prisma.customerSettings.update).not.toHaveBeenCalled()
      expect(result).toEqual({ emailNotifications: true, smsNotifications: false })
    })
  })
})
