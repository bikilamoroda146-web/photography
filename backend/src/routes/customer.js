import { Router } from 'express'
import multer from 'multer'
import { validateOrigin } from '../middleware/originValidation.js'
import { csrfMiddleware } from '../middleware/csrf.js'
import { authenticateSession } from '../middleware/auth.js'
import {
  getProfile,
  updateProfile,
  linkAvatar,
  unlinkAvatar,
} from '../services/customerProfileService.js'
import {
  getSettings,
  updateSettings,
} from '../services/customerSettingsService.js'
import {
  validateImageFile,
  uploadImage,
  deleteImage,
} from '../services/cloudinaryService.js'
import { prisma } from '../lib/prisma.js'
import { profileUpdateSchema, settingsUpdateSchema } from '../validation/customerSchemas.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
})

function handleAvatarUploadError(err, req, res, next) {
  if (err) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Image file must be smaller than 5 MB.',
      })
    }
    return next(err)
  }
  next()
}

const router = Router()

router.get('/profile', validateOrigin, authenticateSession, async (req, res) => {
  const profile = await getProfile(req.user.id)
  return res.json({ ok: true, profile })
})

router.put(
  '/profile',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  async (req, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
    }

    const profile = await updateProfile(req.user.id, {
      name: parsed.data.name,
      phone: parsed.data.phone,
    })

    return res.json({ ok: true, profile })
  }
)

router.get('/settings', validateOrigin, authenticateSession, async (req, res) => {
  const settings = await getSettings(req.user.id)
  return res.json({ ok: true, settings })
})

router.put(
  '/settings',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  async (req, res) => {
    const parsed = settingsUpdateSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid input' })
    }

    const settings = await updateSettings(req.user.id, {
      emailNotifications: parsed.data.emailNotifications,
      smsNotifications: parsed.data.smsNotifications,
    })

    return res.json({ ok: true, settings })
  }
)

router.post(
  '/avatar',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  upload.single('avatar'),
  handleAvatarUploadError,
  async (req, res, next) => {
    let uploadedResult = null
    let mediaRecord = null

    try {
      try {
        validateImageFile(req.file)
      } catch (validationError) {
        return res.status(400).json({
          error: 'Bad Request',
          message: validationError.message,
        })
      }

      uploadedResult = await uploadImage(req.file.buffer, {
        public_id: `avatar_${req.user.id}_${Date.now()}`,
      })

      const existingProfile = await prisma.customerProfile.findUnique({
        where: { userId: req.user.id },
      })

      if (existingProfile && existingProfile.avatarMediaId) {
        const oldMedia = await prisma.media.findUnique({
          where: { id: existingProfile.avatarMediaId },
        })
        if (oldMedia) {
          try {
            await deleteImage(oldMedia.publicId)
          } catch {
            // Log but continue — don't block avatar replacement on old deletion failure
          }
          await prisma.media.delete({ where: { id: oldMedia.id } })
        }
      }

      mediaRecord = await prisma.media.create({
        data: {
          publicId: uploadedResult.publicId,
          url: uploadedResult.url,
          secureUrl: uploadedResult.secureUrl,
          mimeType: uploadedResult.mimeType,
          sizeBytes: uploadedResult.sizeBytes,
          width: uploadedResult.width,
          height: uploadedResult.height,
          kind: 'avatar',
        },
      })

      await linkAvatar(req.user.id, mediaRecord.id)

      return res.json({
        ok: true,
        avatar: {
          mediaId: mediaRecord.id,
          url: mediaRecord.secureUrl,
          publicId: mediaRecord.publicId,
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
      return next(error)
    }
  }
)

router.delete(
  '/avatar',
  validateOrigin,
  csrfMiddleware,
  authenticateSession,
  async (req, res, next) => {
    try {
      const profile = await prisma.customerProfile.findUnique({
        where: { userId: req.user.id },
      })

      if (!profile || !profile.avatarMediaId) {
        return res.json({ ok: true, message: 'No avatar to delete.' })
      }

      const media = await prisma.media.findUnique({
        where: { id: profile.avatarMediaId },
      })

      if (media) {
        try {
          await deleteImage(media.publicId)
        } catch {
          // Log but continue — don't block avatar deletion on Cloudinary failure
        }
        await prisma.media.delete({ where: { id: media.id } })
      }

      await unlinkAvatar(req.user.id)

      return res.json({ ok: true, message: 'Avatar deleted.' })
    } catch (error) {
      return next(error)
    }
  }
)

export default router
