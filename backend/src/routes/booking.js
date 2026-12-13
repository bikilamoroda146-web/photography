import { Router } from 'express'
import { validateOrigin } from '../middleware/originValidation.js'
import { csrfMiddleware } from '../middleware/csrf.js'
import { authenticateSession } from '../middleware/auth.js'
import { requireRole } from '../middleware/auth.js'
import {
  createBooking,
  listCustomerBookings,
  getCustomerBooking,
  cancelCustomerBooking,
  updateCustomerBookingDetails,
} from '../services/bookingService.js'
import {
  listAllBookings,
  getBookingById,
  updateBookingStatus,
  updateBookingDetails,
} from '../services/bookingService.js'
import {
  createBookingSchema,
  customerUpdateBookingDetailsSchema,
  adminUpdateBookingStatusSchema,
  adminUpdateBookingDetailsSchema,
} from '../validation/bookingSchemas.js'

const router = Router()

function handleValidationError(res, parsed) {
  return res.status(400).json({
    error: 'Bad Request',
    message: 'Invalid input',
    issues: parsed.error.issues,
  })
}

function handleServiceError(res, error) {
  const status = error.statusCode || error.status || 500
  return res.status(status).json({
    error: status >= 500 ? 'Internal Server Error' : 'Request Error',
    message: error.message || 'Something went wrong',
  })
}

// ============================================================
// Customer booking endpoints
// ============================================================

router.get(
  '/customer/bookings',
  validateOrigin,
  authenticateSession,
  async (req, res) => {
    try {
      const bookings = await listCustomerBookings(req.user.id)
      return res.json({ ok: true, bookings })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.get(
  '/customer/bookings/:id',
  validateOrigin,
  authenticateSession,
  async (req, res) => {
    try {
      const booking = await getCustomerBooking(req.user.id, req.params.id)
      if (!booking) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Booking not found',
        })
      }
      return res.json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.post(
  '/customer/bookings',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  async (req, res) => {
    const parsed = createBookingSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const booking = await createBooking(req.user.id, parsed.data)
      return res.status(201).json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/customer/bookings/:id/cancel',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  async (req, res) => {
    try {
      const booking = await cancelCustomerBooking(req.user.id, req.params.id)
      return res.json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/customer/bookings/:id/details',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  async (req, res) => {
    const parsed = customerUpdateBookingDetailsSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const booking = await updateCustomerBookingDetails(
        req.user.id,
        req.params.id,
        parsed.data
      )
      return res.json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

// ============================================================
// Admin booking endpoints
// ============================================================

router.get(
  '/admin/bookings',
  validateOrigin,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const bookings = await listAllBookings()
      return res.json({ ok: true, bookings })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.get(
  '/admin/bookings/:id',
  validateOrigin,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const booking = await getBookingById(req.params.id)
      if (!booking) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Booking not found',
        })
      }
      return res.json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/bookings/:id/status',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = adminUpdateBookingStatusSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const booking = await updateBookingStatus(
        req.params.id,
        parsed.data.status,
        req.user.id
      )
      return res.json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/bookings/:id/details',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = adminUpdateBookingDetailsSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const booking = await updateBookingDetails(req.params.id, parsed.data)
      return res.json({ ok: true, booking })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

export default router
