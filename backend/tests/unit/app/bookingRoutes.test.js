import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import { getSharedApp, resetSharedApp } from '../../helpers/shared-app.js'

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
    req.user = { id: 'user-1', role: 'CUSTOMER' }
    next()
  },
  requireRole: () => (req, res, next) => next(),
}))

import {
  getCustomerBooking,
  getBookingById,
} from '../../../src/services/bookingService.js'

import {
  getCustomerBooking,
  getBookingById,
} from '../../../src/services/bookingService.js'

describe('App-level booking route registration', () => {
  beforeEach(() => {
    resetSharedApp()
    vi.resetAllMocks()

    // Default: by-id endpoints return a booking so we verify registration,
    // not "booking not found" handling
    getCustomerBooking.mockResolvedValue({
      id: 'booking-1', reference: 'SAMI-1', status: 'PENDING', customerUserId: 'user-1',
    })
    getBookingById.mockResolvedValue({
      id: 'booking-1', reference: 'SAMI-1', status: 'PENDING',
    })
  })

  afterEach(() => {
    resetSharedApp()
  })

  const endpoints = [
    ['GET', '/api/customer/bookings'],
    ['GET', '/api/customer/bookings/booking-1'],
    ['POST', '/api/customer/bookings'],
    ['PUT', '/api/customer/bookings/booking-1/cancel'],
    ['PUT', '/api/customer/bookings/booking-1/details'],
    ['GET', '/api/admin/bookings'],
    ['GET', '/api/admin/bookings/booking-1'],
    ['PUT', '/api/admin/bookings/booking-1/status'],
    ['PUT', '/api/admin/bookings/booking-1/details'],
  ]

  for (const [method, path] of endpoints) {
    it(`registers ${method} ${path} (does not return route-not-found 404)`, async () => {
      const app = await getSharedApp()

      let res
      if (method === 'GET') {
        res = await request(app).get(path).set('Origin', 'http://localhost:5173')
      } else if (method === 'POST') {
        res = await request(app).post(path).send({}).set('Origin', 'http://localhost:5173')
      } else {
        res = await request(app).put(path).send({}).set('Origin', 'http://localhost:5173')
      }

      // The app-level 404 handler returns message 'Route not found'.
      // A booking-service 404 (e.g. booking not found) means the route IS registered.
      expect(res.body.message).not.toBe('Route not found')
    })
  }

  it('returns route-not-found 404 for unregistered booking-like path', async () => {
    const app = await getSharedApp()
    const res = await request(app).get('/api/customer/bookings-nonexistent').set('Origin', 'http://localhost:5173')
    expect(res.status).toBe(404)
    expect(res.body.message).toBe('Route not found')
  })
})
