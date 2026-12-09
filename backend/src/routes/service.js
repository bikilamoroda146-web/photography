import { Router } from 'express'
import { validateOrigin } from '../middleware/originValidation.js'
import { csrfMiddleware } from '../middleware/csrf.js'
import { authenticateSession } from '../middleware/auth.js'
import { requireRole } from '../middleware/auth.js'
import {
  getPublicServices,
  getPublicServiceById,
  getAdminServices,
  createService,
  updateService,
  updateServiceActiveStatus,
} from '../services/serviceService.js'
import {
  createServiceSchema,
  updateServiceDetailsSchema,
  updateServiceActiveSchema,
} from '../validation/serviceSchemas.js'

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
// Public service endpoints
// ============================================================

router.get(
  '/services',
  validateOrigin,
  async (req, res) => {
    try {
      const services = await getPublicServices()
      return res.json({ ok: true, services })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.get(
  '/services/:id',
  validateOrigin,
  async (req, res) => {
    try {
      const service = await getPublicServiceById(req.params.id)
      return res.json({ ok: true, service })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Service not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

// ============================================================
// Admin service endpoints
// ============================================================

router.get(
  '/admin/services',
  validateOrigin,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const services = await getAdminServices()
      return res.json({ ok: true, services })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.post(
  '/admin/services',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = createServiceSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const service = await createService(parsed.data)
      return res.status(201).json({ ok: true, service })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/services/:id',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = updateServiceDetailsSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const service = await updateService(req.params.id, parsed.data)
      return res.json({ ok: true, service })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Service not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

router.delete(
  '/admin/services/:id',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const service = await updateServiceActiveStatus(req.params.id, false)
      return res.json({ ok: true, service, message: 'Service deactivated.' })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Service not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/services/:id/active',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = updateServiceActiveSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const service = await updateServiceActiveStatus(req.params.id, parsed.data.active)
      return res.json({ ok: true, service })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Service not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

export default router