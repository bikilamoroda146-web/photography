import { Router } from 'express'
import { validateOrigin } from '../middleware/originValidation.js'
import { authenticateSession, requireRole } from '../middleware/auth.js'
import { listAdminCustomers } from '../services/adminCustomerService.js'
import { adminCustomersQuerySchema } from '../validation/customerSchemas.js'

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

router.get(
  '/admin/customers',
  validateOrigin,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = adminCustomersQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const result = await listAdminCustomers(parsed.data)
      return res.json({ ok: true, ...result })
    } catch (error) {
      return handleServiceError(res, error)
    }
  },
)

export default router
