import { Router } from 'express'
import multer from 'multer'
import { validateOrigin } from '../middleware/originValidation.js'
import { csrfMiddleware } from '../middleware/csrf.js'
import { authenticateSession } from '../middleware/auth.js'
import { requireRole } from '../middleware/auth.js'
import {
  getPublicPortfolioProjects,
  getAdminPortfolioProjects,
  getAdminPortfolioProjectById,
  createPortfolioProject,
  updatePortfolioProject,
  updatePortfolioPublishedStatus,
  bulkUpdatePortfolioPublishedStatus,
  deletePortfolioProject,
} from '../services/portfolioService.js'
import {
  validateImageFile,
  uploadImage,
  deleteImage,
} from '../services/cloudinaryService.js'
import { prisma } from '../lib/prisma.js'
import {
  createPortfolioProjectSchema,
  updatePortfolioProjectSchema,
  updatePortfolioPublishedSchema,
  bulkUpdatePortfolioPublishedSchema,
} from '../validation/portfolioSchemas.js'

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
// Public portfolio endpoints
// ============================================================

router.get(
  '/portfolio',
  validateOrigin,
  async (req, res) => {
    try {
      const projects = await getPublicPortfolioProjects()
      return res.json({ ok: true, projects })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

// ============================================================
// Admin portfolio endpoints
// ============================================================

router.get(
  '/admin/portfolio',
  validateOrigin,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const projects = await getAdminPortfolioProjects()
      return res.json({ ok: true, projects })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.get(
  '/admin/portfolio/:id',
  validateOrigin,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const project = await getAdminPortfolioProjectById(req.params.id)
      return res.json({ ok: true, project })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Portfolio project not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

router.post(
  '/admin/portfolio',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = createPortfolioProjectSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const project = await createPortfolioProject(parsed.data)
      return res.status(201).json({ ok: true, project })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/portfolio/bulk-published',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = bulkUpdatePortfolioPublishedSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const result = await bulkUpdatePortfolioPublishedStatus(parsed.data.published)
      return res.json({ ok: true, updated: result.updated, published: result.published })
    } catch (error) {
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/portfolio/:id',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = updatePortfolioProjectSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const project = await updatePortfolioProject(req.params.id, parsed.data)
      return res.json({ ok: true, project })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Portfolio project not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

router.put(
  '/admin/portfolio/:id/published',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    const parsed = updatePortfolioPublishedSchema.safeParse(req.body)
    if (!parsed.success) {
      return handleValidationError(res, parsed)
    }

    try {
      const project = await updatePortfolioPublishedStatus(req.params.id, parsed.data.published)
      return res.json({ ok: true, project })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Portfolio project not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

router.delete(
  '/admin/portfolio/:id',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  requireRole('ADMIN'),
  async (req, res) => {
    try {
      const result = await deletePortfolioProject(req.params.id)
      return res.json({ ok: true, ...result })
    } catch (error) {
      if (error.statusCode === 404) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Portfolio project not found',
        })
      }
      return handleServiceError(res, error)
    }
  }
)

// ============================================================
// Admin portfolio image upload
// ============================================================

router.post(
  '/admin/portfolio/upload',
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
        folder: 'sami-photography/portfolio',
        public_id: `portfolio_${req.user.id}_${Date.now()}`,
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
          kind: 'photo',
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

export default router