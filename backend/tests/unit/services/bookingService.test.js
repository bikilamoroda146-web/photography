import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/lib/prisma.js', () => {
  const mockPrisma = {
    service: {
      findFirst: vi.fn(),
    },
    booking: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    bookingItem: {
      create: vi.fn(),
    },
    bookingStatusHistory: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  }
  return { prisma: mockPrisma }
})

import {
  createBooking,
  listCustomerBookings,
  getCustomerBooking,
  cancelCustomerBooking,
  updateCustomerBookingDetails,
  listAllBookings,
  getBookingById,
  updateBookingStatus,
  updateBookingDetails,
  generateReference,
  VALID_TRANSITIONS,
} from '../../../src/services/bookingService.js'
import { prisma } from '../../../src/lib/prisma.js'

beforeEach(() => {
  vi.resetAllMocks()

  // Default: $transaction passes the mock prisma as the transactional client
  prisma.$transaction.mockImplementation(async (callback) => callback(prisma))
})

describe('bookingService.js', () => {
  describe('createBooking', () => {
    it('creates booking and booking item atomically with service pricing from DB', async () => {
      prisma.service.findFirst.mockResolvedValue({
        id: 'service-1',
        name: 'Wedding Photography',
        fixedPrice: '1500.00',
        currency: 'ETB',
        description: 'Full day wedding coverage',
        active: true,
      })

      const bookingResult = {
        id: 'booking-1',
        reference: 'SAMI-ABC-123',
        customerUserId: 'user-1',
        preferredDate: new Date('2026-02-15T00:00:00Z'),
        preferredTime: '10:00',
        eventAddress: '123 Main St',
        eventLocation: 'Addis Ababa',
        guestCount: 50,
        specialRequests: 'None',
        status: 'PENDING',
        submittedAt: new Date(),
        confirmedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [],
      }

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.create.mockResolvedValueOnce({ ...bookingResult, id: 'booking-1' })
        tx.bookingItem.create.mockResolvedValueOnce({ id: 'item-1', bookingId: 'booking-1' })
        tx.booking.findUnique.mockResolvedValueOnce({
          ...bookingResult,
          items: [{ id: 'item-1', serviceId: 'service-1', serviceName: 'Wedding Photography', serviceDescription: 'Full day wedding coverage', agreedPrice: '1500.00', currency: 'ETB', createdAt: new Date() }],
        })
        return callback(tx)
      })

      const result = await createBooking('user-1', {
        serviceName: 'Wedding Photography',
        serviceDescription: 'Custom description',
        preferredDate: '2026-02-15',
        preferredTime: '10:00',
        eventAddress: '123 Main St',
        eventLocation: 'Addis Ababa',
        guestCount: 50,
        specialRequests: 'None',
        currency: 'ETB',
      })

      expect(prisma.service.findFirst).toHaveBeenCalledWith({
        where: { name: 'Wedding Photography', active: true },
      })
      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
      expect(prisma.booking.create).toHaveBeenCalledWith({
        data: {
          reference: expect.any(String),
          customerUserId: 'user-1',
          preferredDate: expect.any(Date),
          preferredTime: '10:00',
          eventAddress: '123 Main St',
          eventLocation: 'Addis Ababa',
          guestCount: 50,
          specialRequests: 'None',
          status: 'PENDING',
        },
      })
      expect(prisma.bookingItem.create).toHaveBeenCalledWith({
        data: {
          bookingId: 'booking-1',
          serviceId: 'service-1',
          serviceName: 'Wedding Photography',
          serviceDescription: 'Custom description',
          agreedPrice: '1500.00',
          currency: 'ETB',
        },
      })
      expect(result.reference).toMatch(/^SAMI-/)
      expect(result.status).toBe('PENDING')
      expect(result.items[0].serviceId).toBe('service-1')
      expect(result.items[0].agreedPrice).toBe('1500.00')
    })

    it('creates booking without service pricing when service not found', async () => {
      prisma.service.findFirst.mockResolvedValue(null)

      const bookingResult = {
        id: 'booking-1',
        reference: 'SAMI-XYZ-999',
        customerUserId: 'user-1',
        preferredDate: new Date('2026-02-15T00:00:00Z'),
        preferredTime: null,
        eventAddress: '',
        eventLocation: '',
        guestCount: null,
        specialRequests: null,
        status: 'PENDING',
        submittedAt: new Date(),
        confirmedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [],
      }

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.create.mockResolvedValueOnce({ ...bookingResult })
        tx.bookingItem.create.mockResolvedValueOnce({ id: 'item-1', bookingId: 'booking-1' })
        tx.booking.findUnique.mockResolvedValueOnce({ ...bookingResult, items: [{ id: 'item-1', serviceId: null, serviceName: 'Unknown Service', serviceDescription: '', agreedPrice: null, currency: 'ETB', createdAt: new Date() }] })
        return callback(tx)
      })

      const result = await createBooking('user-1', {
        serviceName: 'Unknown Service',
        preferredDate: '2026-02-15',
      })

      expect(result.items[0].serviceId).toBeNull()
      expect(result.items[0].agreedPrice).toBeNull()
      expect(result.items[0].currency).toBe('ETB')
    })

    it('uses input currency when service not found', async () => {
      prisma.service.findFirst.mockResolvedValue(null)

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.create.mockResolvedValueOnce({ id: 'booking-1', reference: 'SAMI-1', customerUserId: 'user-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, status: 'PENDING', submittedAt: new Date(), confirmedAt: null, createdAt: new Date(), updatedAt: new Date() })
        tx.bookingItem.create.mockResolvedValueOnce({ id: 'item-1', bookingId: 'booking-1' })
        tx.booking.findUnique.mockResolvedValueOnce({ id: 'booking-1', items: [{ id: 'item-1', serviceId: null, serviceName: 'Unknown Service', serviceDescription: '', agreedPrice: null, currency: 'USD', createdAt: new Date() }] })
        return callback(tx)
      })

      const result = await createBooking('user-1', {
        serviceName: 'Unknown Service',
        preferredDate: '2026-02-15',
        currency: 'USD',
      })

      expect(result.items[0].currency).toBe('USD')
    })
  })

  describe('listCustomerBookings', () => {
    it('returns only bookings belonging to the customer', async () => {
      prisma.booking.findMany.mockResolvedValue([
        { id: 'b-1', customerUserId: 'user-1', status: 'PENDING', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null },
      ])

      const result = await listCustomerBookings('user-1')

      expect(prisma.booking.findMany).toHaveBeenCalledWith({
        where: { customerUserId: 'user-1' },
        include: { items: true },
        orderBy: { createdAt: 'desc' },
      })
      expect(result).toHaveLength(1)
      expect(result[0].customerUserId).toBe('user-1')
    })

    it('returns empty array when customer has no bookings', async () => {
      prisma.booking.findMany.mockResolvedValue([])

      const result = await listCustomerBookings('user-2')

      expect(result).toEqual([])
    })
  })

  describe('getCustomerBooking', () => {
    it('returns booking when it belongs to the customer', async () => {
      prisma.booking.findFirst.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'PENDING', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null,
      })

      const result = await getCustomerBooking('user-1', 'b-1')

      expect(prisma.booking.findFirst).toHaveBeenCalledWith({
        where: { id: 'b-1', customerUserId: 'user-1' },
        include: { items: true },
      })
      expect(result.id).toBe('b-1')
    })

    it('returns null when booking belongs to another customer', async () => {
      prisma.booking.findFirst.mockResolvedValue(null)

      const result = await getCustomerBooking('user-2', 'b-1')

      expect(result).toBeNull()
    })

    it('returns null when booking does not exist', async () => {
      prisma.booking.findFirst.mockResolvedValue(null)

      const result = await getCustomerBooking('user-1', 'nonexistent')

      expect(result).toBeNull()
    })
  })

  describe('cancelCustomerBooking', () => {
    it('cancels a pending booking and records status history', async () => {
      prisma.booking.findFirst.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'PENDING',
      })

      const updatedBooking = { id: 'b-1', customerUserId: 'user-1', status: 'CANCELLED', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null }

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.update.mockResolvedValueOnce(updatedBooking)
        tx.bookingStatusHistory.create.mockResolvedValueOnce({ id: 'h-1', bookingId: 'b-1', status: 'CANCELLED', changedByUserId: 'user-1' })
        return callback(tx)
      })

      const result = await cancelCustomerBooking('user-1', 'b-1')

      expect(prisma.booking.findFirst).toHaveBeenCalledWith({
        where: { id: 'b-1', customerUserId: 'user-1' },
      })
      expect(prisma.booking.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: { status: 'CANCELLED' },
      })
      expect(prisma.bookingStatusHistory.create).toHaveBeenCalledWith({
        data: {
          bookingId: 'b-1',
          status: 'CANCELLED',
          changedByUserId: 'user-1',
        },
      })
      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
      expect(result.status).toBe('CANCELLED')
    })

    it('throws 404 when booking not found or not owned by customer', async () => {
      prisma.booking.findFirst.mockResolvedValue(null)

      await expect(cancelCustomerBooking('user-2', 'b-1')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Booking not found',
      })
      expect(prisma.booking.update).not.toHaveBeenCalled()
      expect(prisma.bookingStatusHistory.create).not.toHaveBeenCalled()
    })

    it('throws 400 when booking is not cancellable', async () => {
      prisma.booking.findFirst.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'COMPLETED',
      })

      await expect(cancelCustomerBooking('user-1', 'b-1')).rejects.toMatchObject({
        statusCode: 400,
      })
      expect(prisma.booking.update).not.toHaveBeenCalled()
    })

    it('cancels a confirmed booking and records status history', async () => {
      prisma.booking.findFirst.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'CONFIRMED',
      })

      const updatedBooking = { id: 'b-1', customerUserId: 'user-1', status: 'CANCELLED', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null }

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.update.mockResolvedValueOnce(updatedBooking)
        tx.bookingStatusHistory.create.mockResolvedValueOnce({ id: 'h-1', bookingId: 'b-1', status: 'CANCELLED', changedByUserId: 'user-1' })
        return callback(tx)
      })

      const result = await cancelCustomerBooking('user-1', 'b-1')

      expect(result.status).toBe('CANCELLED')
      expect(prisma.bookingStatusHistory.create).toHaveBeenCalledWith({
        data: {
          bookingId: 'b-1',
          status: 'CANCELLED',
          changedByUserId: 'user-1',
        },
      })
    })
  })

  describe('updateCustomerBookingDetails', () => {
    it('updates permitted fields only when pending', async () => {
      prisma.booking.findFirst.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'PENDING',
      })

      const updatedBooking = { id: 'b-1', customerUserId: 'user-1', status: 'PENDING', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date('2026-02-20T00:00:00Z'), preferredTime: '14:00', eventAddress: '456 New St', eventLocation: '', guestCount: null, specialRequests: 'Updated', submittedAt: new Date(), confirmedAt: null }

      prisma.booking.update.mockResolvedValue(updatedBooking)

      const result = await updateCustomerBookingDetails('user-1', 'b-1', {
        preferredDate: '2026-02-20',
        preferredTime: '14:00',
        eventAddress: '456 New St',
        specialRequests: 'Updated',
      })

      expect(prisma.booking.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: {
          preferredDate: expect.any(Date),
          preferredTime: '14:00',
          eventAddress: '456 New St',
          specialRequests: 'Updated',
        },
        include: { items: true },
      })
      expect(result.status).toBe('PENDING')
    })

    it('throws 404 when booking not owned by customer', async () => {
      prisma.booking.findFirst.mockResolvedValue(null)

      await expect(updateCustomerBookingDetails('user-2', 'b-1', {})).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it('throws 400 when booking is not pending', async () => {
      prisma.booking.findFirst.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'CONFIRMED',
      })

      await expect(updateCustomerBookingDetails('user-1', 'b-1', { eventAddress: 'New' })).rejects.toMatchObject({
        statusCode: 400,
      })
      expect(prisma.booking.update).not.toHaveBeenCalled()
    })
  })

  describe('listAllBookings (admin)', () => {
    it('returns all bookings with customer info', async () => {
      prisma.booking.findMany.mockResolvedValue([
        { id: 'b-1', customerUserId: 'user-1', status: 'PENDING', items: [], customer: { id: 'user-1', email: 'a@test.com' }, createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null },
      ])

      const result = await listAllBookings()

      expect(prisma.booking.findMany).toHaveBeenCalledWith({
        include: { items: true, customer: true },
        orderBy: { createdAt: 'desc' },
      })
      expect(result).toHaveLength(1)
      expect(result[0].customer).toEqual({ id: 'user-1', email: 'a@test.com' })
    })
  })

  describe('getBookingById (admin)', () => {
    it('returns booking by id', async () => {
      prisma.booking.findUnique.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'PENDING', items: [], customer: { id: 'user-1' }, createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null,
      })

      const result = await getBookingById('b-1')

      expect(prisma.booking.findUnique).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        include: { items: true, customer: true },
      })
      expect(result.id).toBe('b-1')
    })

    it('returns null when booking does not exist', async () => {
      prisma.booking.findUnique.mockResolvedValue(null)

      const result = await getBookingById('nonexistent')

      expect(result).toBeNull()
    })
  })

  describe('updateBookingStatus (admin)', () => {
    it('transitions pending to confirmed and records history', async () => {
      prisma.booking.findUnique.mockResolvedValue({ id: 'b-1', status: 'PENDING' })

      const updatedBooking = { id: 'b-1', status: 'CONFIRMED', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null, customerUserId: 'user-1' }

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.update.mockResolvedValueOnce(updatedBooking)
        tx.bookingStatusHistory.create.mockResolvedValueOnce({ id: 'h-1', bookingId: 'b-1', status: 'CONFIRMED', changedByUserId: 'admin-1' })
        tx.booking.findUnique.mockResolvedValueOnce({ ...updatedBooking, items: [] })
        return callback(tx)
      })

      const result = await updateBookingStatus('b-1', 'CONFIRMED', 'admin-1')

      expect(prisma.booking.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: { status: 'CONFIRMED' },
      })
      expect(prisma.bookingStatusHistory.create).toHaveBeenCalledWith({
        data: { bookingId: 'b-1', status: 'CONFIRMED', changedByUserId: 'admin-1' },
      })
      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
      expect(result.status).toBe('CONFIRMED')
    })

    it('rejects invalid status transition', async () => {
      prisma.booking.findUnique.mockResolvedValue({ id: 'b-1', status: 'CANCELLED' })

      await expect(updateBookingStatus('b-1', 'CONFIRMED', 'admin-1')).rejects.toMatchObject({
        statusCode: 400,
      })
      expect(prisma.booking.update).not.toHaveBeenCalled()
      expect(prisma.bookingStatusHistory.create).not.toHaveBeenCalled()
    })

    it.each([
      ['PENDING', 'REJECTED'],
      ['PENDING', 'CANCELLED'],
      ['CONFIRMED', 'COMPLETED'],
      ['CONFIRMED', 'CANCELLED'],
    ])('transitions %s to %s and records history', async (from, to) => {
      prisma.booking.findUnique.mockResolvedValue({ id: 'b-1', status: from })

      const updatedBooking = { id: 'b-1', status: to, items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date(), preferredTime: null, eventAddress: '', eventLocation: '', guestCount: null, specialRequests: null, submittedAt: new Date(), confirmedAt: null, customerUserId: 'user-1' }

      prisma.$transaction.mockImplementation(async (callback) => {
        const tx = prisma
        tx.booking.update.mockResolvedValueOnce(updatedBooking)
        tx.bookingStatusHistory.create.mockResolvedValueOnce({ id: 'h-1', bookingId: 'b-1', status: to, changedByUserId: 'admin-1' })
        tx.booking.findUnique.mockResolvedValueOnce({ ...updatedBooking, items: [] })
        return callback(tx)
      })

      const result = await updateBookingStatus('b-1', to, 'admin-1')

      expect(prisma.booking.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: { status: to },
      })
      expect(prisma.bookingStatusHistory.create).toHaveBeenCalledWith({
        data: { bookingId: 'b-1', status: to, changedByUserId: 'admin-1' },
      })
      expect(result.status).toBe(to)
    })

    it('throws 404 when booking does not exist', async () => {
      prisma.booking.findUnique.mockResolvedValue(null)

      await expect(updateBookingStatus('b-1', 'CONFIRMED', 'admin-1')).rejects.toMatchObject({
        statusCode: 404,
      })
    })
  })

  describe('updateBookingDetails (admin)', () => {
    it('updates permitted fields for any booking', async () => {
      prisma.booking.findUnique.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-1', status: 'CONFIRMED',
      })

      const updatedBooking = { id: 'b-1', customerUserId: 'user-1', status: 'CONFIRMED', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date('2026-02-25T00:00:00Z'), preferredTime: '11:00', eventAddress: '789 Admin St', eventLocation: '', guestCount: 30, specialRequests: 'Admin note', submittedAt: new Date(), confirmedAt: null }

      prisma.booking.update.mockResolvedValue(updatedBooking)

      const result = await updateBookingDetails('b-1', {
        preferredDate: '2026-02-25',
        preferredTime: '11:00',
        eventAddress: '789 Admin St',
        guestCount: 30,
        specialRequests: 'Admin note',
      })

      expect(prisma.booking.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: {
          preferredDate: expect.any(Date),
          preferredTime: '11:00',
          eventAddress: '789 Admin St',
          guestCount: 30,
          specialRequests: 'Admin note',
        },
        include: { items: true },
      })
      expect(result.status).toBe('CONFIRMED')
    })

    it('throws 404 when booking does not exist', async () => {
      prisma.booking.findUnique.mockResolvedValue(null)

      await expect(updateBookingDetails('b-1', {})).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it('allows admin to update details of another customer booking', async () => {
      prisma.booking.findUnique.mockResolvedValue({
        id: 'b-1', customerUserId: 'user-99', status: 'PENDING',
      })

      const updatedBooking = { id: 'b-1', customerUserId: 'user-99', status: 'PENDING', items: [], createdAt: new Date(), updatedAt: new Date(), reference: 'SAMI-1', preferredDate: new Date('2026-02-25T00:00:00Z'), preferredTime: '11:00', eventAddress: '789 Admin St', eventLocation: '', guestCount: 30, specialRequests: 'Admin note', submittedAt: new Date(), confirmedAt: null }

      prisma.booking.update.mockResolvedValue(updatedBooking)

      const result = await updateBookingDetails('b-1', {
        eventAddress: '789 Admin St',
        guestCount: 30,
      })

      expect(prisma.booking.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: {
          eventAddress: '789 Admin St',
          guestCount: 30,
        },
        include: { items: true },
      })
      expect(result.customerUserId).toBe('user-99')
    })
  })

  describe('generateReference', () => {
    it('returns a reference with the SAMI prefix', () => {
      const ref = generateReference()
      expect(ref).toMatch(/^SAMI-/)
    })

    it('returns a unique reference on each call', () => {
      const refs = new Set()
      for (let i = 0; i < 100; i++) {
        refs.add(generateReference())
      }
      expect(refs.size).toBe(100)
    })

    it('returns a reference with timestamp and random segments', () => {
      const ref = generateReference()
      const parts = ref.split('-')
      expect(parts).toHaveLength(3)
      expect(parts[0]).toBe('SAMI')
      expect(parts[1].length).toBeGreaterThan(0)
      expect(parts[2].length).toBe(6)
    })
  })

  describe('VALID_TRANSITIONS', () => {
    it('defines all valid transitions from PENDING', () => {
      expect(VALID_TRANSITIONS.PENDING).toEqual(['CONFIRMED', 'REJECTED', 'CANCELLED'])
    })

    it('defines all valid transitions from CONFIRMED', () => {
      expect(VALID_TRANSITIONS.CONFIRMED).toEqual(['COMPLETED', 'CANCELLED'])
    })

    it('defines no valid transitions from terminal states', () => {
      expect(VALID_TRANSITIONS.REJECTED).toEqual([])
      expect(VALID_TRANSITIONS.CANCELLED).toEqual([])
      expect(VALID_TRANSITIONS.COMPLETED).toEqual([])
    })
  })
})
