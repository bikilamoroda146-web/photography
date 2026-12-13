import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../../../src/services/bookingService.js', () => ({
  createBooking: vi.fn(),
  listCustomerBookings: vi.fn(),
  getCustomerBooking: vi.fn(),
  cancelCustomerBooking: vi.fn(),
  updateCustomerBookingDetails: vi.fn(),
  listAllBookings: vi.fn(),
  getBookingById: vi.fn(),
  updateBookingStatus: vi.fn(),
  updateBookingDetails: vi.fn(),
}))

vi.mock('../../../src/middleware/originValidation.js', () => ({
  validateOrigin: (req, res, next) => next(),
}))

vi.mock('../../../src/middleware/csrf.js', () => ({
  csrfMiddleware: (req, res, next) => next(),
}))

vi.mock('../../../src/middleware/auth.js', () => ({
  authenticateSession: (req, res, next) => {
    if (!req.user) {
      req.user = { id: 'user-1', role: 'CUSTOMER' }
    }
    next()
  },
  requireRole: (role) => (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ error: 'Forbidden', message: 'Insufficient permissions' })
    }
    next()
  },
}))

import bookingRouter from '../../../src/routes/booking.js'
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
} from '../../../src/services/bookingService.js'

function createAppWithUser(user) {
  const app = express()
  app.use(express.json())
  app.use((req, res, next) => {
    req.user = user
    next()
  })
  app.use(bookingRouter)
  return app
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('Booking Routes', () => {
  describe('GET /customer/bookings', () => {
    it('returns customer bookings', async () => {
      listCustomerBookings.mockResolvedValue([
        { id: 'b-1', reference: 'SAMI-1', status: 'PENDING', customerUserId: 'user-1' },
      ])

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/customer/bookings')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.bookings).toHaveLength(1)
      expect(listCustomerBookings).toHaveBeenCalledWith('user-1')
    })

    it('returns 500 for unexpected service errors', async () => {
      const error = new Error('Database connection failed')
      listCustomerBookings.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/customer/bookings')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })

  describe('GET /customer/bookings/:id', () => {
    it('returns a booking belonging to the customer', async () => {
      getCustomerBooking.mockResolvedValue({
        id: 'b-1', reference: 'SAMI-1', status: 'PENDING', customerUserId: 'user-1',
      })

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/customer/bookings/b-1')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.id).toBe('b-1')
      expect(getCustomerBooking).toHaveBeenCalledWith('user-1', 'b-1')
    })

    it('returns 404 when booking not found', async () => {
      getCustomerBooking.mockResolvedValue(null)

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/customer/bookings/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })
  })

  describe('POST /customer/bookings', () => {
    it('creates a booking and returns 201', async () => {
      createBooking.mockResolvedValue({
        id: 'b-1', reference: 'SAMI-ABC-123', status: 'PENDING', customerUserId: 'user-1',
      })

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).post('/customer/bookings').send({
        serviceName: 'Wedding Photography',
        preferredDate: '2026-02-15',
        preferredTime: '10:00',
      })

      expect(res.status).toBe(201)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.reference).toBe('SAMI-ABC-123')
      expect(createBooking).toHaveBeenCalledWith('user-1', {
        serviceName: 'Wedding Photography',
        preferredDate: '2026-02-15',
        preferredTime: '10:00',
        currency: 'ETB',
      })
    })

    it('returns 400 for invalid input', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).post('/customer/bookings').send({
        serviceName: '',
        preferredDate: 'not-a-date',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(createBooking).not.toHaveBeenCalled()
    })
  })

  describe('PUT /customer/bookings/:id/cancel', () => {
    it('cancels a booking and returns 200', async () => {
      cancelCustomerBooking.mockResolvedValue({
        id: 'b-1', status: 'CANCELLED', customerUserId: 'user-1',
      })

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/customer/bookings/b-1/cancel')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.status).toBe('CANCELLED')
      expect(cancelCustomerBooking).toHaveBeenCalledWith('user-1', 'b-1')
    })

    it('returns 404 when booking not found', async () => {
      const error = new Error('Booking not found')
      error.statusCode = 404
      cancelCustomerBooking.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/customer/bookings/b-1/cancel')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Request Error')
    })

    it('returns 400 when booking is not cancellable', async () => {
      const error = new Error('Cannot cancel a booking in status COMPLETED')
      error.statusCode = 400
      cancelCustomerBooking.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/customer/bookings/b-1/cancel')

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Request Error')
    })
  })

  describe('PUT /customer/bookings/:id/details', () => {
    it('updates booking details and returns 200', async () => {
      updateCustomerBookingDetails.mockResolvedValue({
        id: 'b-1', status: 'PENDING', customerUserId: 'user-1',
      })

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/customer/bookings/b-1/details').send({
        preferredDate: '2026-02-20',
        preferredTime: '14:00',
      })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(updateCustomerBookingDetails).toHaveBeenCalledWith('user-1', 'b-1', {
        preferredDate: '2026-02-20',
        preferredTime: '14:00',
      })
    })

    it('returns 400 for invalid input', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/customer/bookings/b-1/details').send({
        preferredDate: 'not-a-date',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(updateCustomerBookingDetails).not.toHaveBeenCalled()
    })

    it('returns 404 when booking not found', async () => {
      const error = new Error('Booking not found')
      error.statusCode = 404
      updateCustomerBookingDetails.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/customer/bookings/b-1/details').send({
        eventAddress: 'New Address',
      })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Request Error')
    })
  })

  describe('GET /admin/bookings', () => {
    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/admin/bookings')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns all bookings for admin users', async () => {
      listAllBookings.mockResolvedValue([
        { id: 'b-1', reference: 'SAMI-1', status: 'PENDING' },
      ])

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/bookings')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.bookings).toHaveLength(1)
    })
  })

  describe('GET /admin/bookings/:id', () => {
    it('returns a booking by id for admin', async () => {
      getBookingById.mockResolvedValue({
        id: 'b-1', reference: 'SAMI-1', status: 'PENDING',
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/bookings/b-1')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(getBookingById).toHaveBeenCalledWith('b-1')
    })

    it('returns 404 when booking does not exist', async () => {
      getBookingById.mockResolvedValue(null)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/bookings/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })
  })

  describe('PUT /admin/bookings/:id/status', () => {
    it('updates booking status for admin', async () => {
      updateBookingStatus.mockResolvedValue({
        id: 'b-1', status: 'CONFIRMED',
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/bookings/b-1/status').send({
        status: 'CONFIRMED',
      })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(updateBookingStatus).toHaveBeenCalledWith('b-1', 'CONFIRMED', 'admin-1')
    })

    it('returns 400 for invalid status transition', async () => {
      const error = new Error('Invalid status transition from CANCELLED to CONFIRMED')
      error.statusCode = 400
      updateBookingStatus.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/bookings/b-1/status').send({
        status: 'CONFIRMED',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Request Error')
    })
  })

  describe('PUT /admin/bookings/:id/details', () => {
    it('updates booking details for admin', async () => {
      updateBookingDetails.mockResolvedValue({
        id: 'b-1', status: 'CONFIRMED',
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/bookings/b-1/details').send({
        eventAddress: '789 Admin St',
        guestCount: 30,
      })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(updateBookingDetails).toHaveBeenCalledWith('b-1', {
        eventAddress: '789 Admin St',
        guestCount: 30,
      })
    })

    it('returns 404 when booking does not exist', async () => {
      const error = new Error('Booking not found')
      error.statusCode = 404
      updateBookingDetails.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/bookings/b-1/details').send({})

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Request Error')
    })
  })
})
