import { Router } from 'express'
import multer from 'multer'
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
import {
  validateImageFile,
  uploadImage,
  deleteImage,
} from '../services/cloudinaryService.js'
import { prisma } from '../lib/prisma.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
})

function handleMulterError(err, req, res, next) {
  if (err) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'Request Error',
        message: 'Image file must be smaller than 5 MB.',
      })
    }
    return res.status(400).json({
      error: 'Request Error',
      message: err.message,
    })
  }
  next()
}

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

// ============================================================
// Admin service image upload
// ============================================================

router.post(
  '/admin/services/upload',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  upload.single('image'),
  handleMulterError,
  async (req, res) => {
    let uploadedResult = null
    let mediaRecord = null

    try {
      validateImageFile(req.file)

      uploadedResult = await uploadImage(req.file.buffer, {
        folder: 'sami-photography/services',
        public_id: `service_${req.user.id}_${Date.now()}`,
      })

      mediaRecord = await prisma.media.create({
        data: {
          publicId: uploadedResult.publicId,
          url: uploadedResult.url,
          secureUrl: uploadedResult.secureUrl,
          mimeType: uploadedResult.mimeType,
          sizeBytes: uploadedResult.sizeBytes,
          width: uploadedResult.width,
          height: uploadedResult.height,
          kind: 'service',
        },
      })

      return res.status(201).json({
        ok: true,
        media: {
          mediaId: mediaRecord.id,
          publicId: mediaRecord.publicId,
          url: mediaRecord.url,
          secureUrl: mediaRecord.secureUrl,
          mimeType: mediaRecord.mimeType,
          sizeBytes: mediaRecord.sizeBytes,
          width: mediaRecord.width,
          height: mediaRecord.height,
        },
      })
    } catch (error) {
      if (uploadedResult && uploadedResult.publicId) {
        try {
          await deleteImage(uploadedResult.publicId)
        } catch {}
      }
      if (mediaRecord) {
        try {
          await prisma.media.delete({ where: { id: mediaRecord.id } })
        } catch {}
      }

      const isValidationError =
        error.message === 'No image file provided.' ||
        error.message === 'Only JPEG, PNG, and WebP images are allowed.' ||
        error.message === 'Image file must be smaller than 5 MB.' ||
        error.message === 'Image file is empty.'

      const status = isValidationError ? 400 : (error.statusCode || error.status || 500)
      return res.status(status).json({
        error: status >= 500 ? 'Internal Server Error' : 'Request Error',
        message: error.message || 'Something went wrong',
      })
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