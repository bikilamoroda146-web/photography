import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../../../src/services/serviceService.js', () => ({
  getPublicServices: vi.fn(),
  getPublicServiceById: vi.fn(),
  getAdminServices: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  updateServiceActiveStatus: vi.fn(),
}))

vi.mock('../../../src/services/cloudinaryService.js', () => ({
  validateImageFile: vi.fn(),
  uploadImage: vi.fn(),
  deleteImage: vi.fn(),
}))

vi.mock('../../../src/lib/prisma.js', () => ({
  prisma: {
    media: {
      create: vi.fn(),
      delete: vi.fn(),
    },
  },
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

import serviceRouter from '../../../src/routes/service.js'
import {
  getPublicServices,
  getPublicServiceById,
  getAdminServices,
  createService,
  updateService,
  updateServiceActiveStatus,
} from '../../../src/services/serviceService.js'
import { validateImageFile, uploadImage, deleteImage } from '../../../src/services/cloudinaryService.js'
import { prisma } from '../../../src/lib/prisma.js'

function createAppWithUser(user) {
  const app = express()
  app.use(express.json())
  app.use((req, res, next) => {
    req.user = user
    next()
  })
  app.use(serviceRouter)
  return app
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('Service Routes', () => {
  describe('GET /services (public)', () => {
    it('returns active services without authentication', async () => {
      getPublicServices.mockResolvedValue([
        { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', pricingType: 'FIXED', fixedPrice: '1500.00', currency: 'ETB', imageMediaId: null, active: true, createdAt: new Date(), updatedAt: new Date() },
      ])

      const app = createAppWithUser(null)
      const res = await request(app).get('/services')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.services).toHaveLength(1)
      expect(getPublicServices).toHaveBeenCalled()
    })

    it('returns 500 for unexpected service errors', async () => {
      const error = new Error('Database connection failed')
      getPublicServices.mockRejectedValue(error)

      const app = createAppWithUser(null)
      const res = await request(app).get('/services')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })

  describe('GET /services/:id (public)', () => {
    it('returns an active service by id', async () => {
      getPublicServiceById.mockResolvedValue({
        id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', pricingType: 'FIXED', fixedPrice: '1500.00', currency: 'ETB', imageMediaId: null, active: true, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser(null)
      const res = await request(app).get('/services/svc-1')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.service.id).toBe('svc-1')
      expect(getPublicServiceById).toHaveBeenCalledWith('svc-1')
    })

    it('returns 404 when service not found or inactive', async () => {
      const error = new Error('Service not found')
      error.statusCode = 404
      getPublicServiceById.mockRejectedValue(error)

      const app = createAppWithUser(null)
      const res = await request(app).get('/services/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })
  })

  describe('GET /admin/services', () => {
    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/admin/services')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns all services including inactive for admin', async () => {
      getAdminServices.mockResolvedValue([
        { id: 'svc-1', name: 'Portrait Photography', active: true },
        { id: 'svc-2', name: 'Wedding Photography', active: false },
      ])

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/services')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.services).toHaveLength(2)
    })
  })

  describe('POST /admin/services', () => {
    it('creates a service and returns 201 for admin', async () => {
      createService.mockResolvedValue({
        id: 'svc-new', name: 'New Service', description: 'Description', pricingType: 'FIXED', fixedPrice: '2000.00', currency: 'ETB', imageMediaId: null, active: true, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).post('/admin/services').send({
        name: 'New Service',
        description: 'Description',
        pricingType: 'FIXED',
        fixedPrice: '2000.00',
        currency: 'ETB',
      })

      expect(res.status).toBe(201)
      expect(res.body.ok).toBe(true)
      expect(res.body.service.name).toBe('New Service')
      expect(createService).toHaveBeenCalledWith({
        name: 'New Service',
        description: 'Description',
        pricingType: 'FIXED',
        fixedPrice: '2000.00',
        currency: 'ETB',
        active: true,
      })
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).post('/admin/services').send({
        name: 'New Service',
        description: 'Description',
        pricingType: 'FIXED',
        fixedPrice: '2000.00',
      })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 400 for invalid input', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).post('/admin/services').send({
        name: '',
        pricingType: 'INVALID',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(createService).not.toHaveBeenCalled()
    })

    it('returns 400 for FIXED pricing without fixedPrice', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).post('/admin/services').send({
        name: 'Service',
        description: 'Description',
        pricingType: 'FIXED',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })

  describe('PUT /admin/services/:id', () => {
    it('updates service details for admin', async () => {
      updateService.mockResolvedValue({
        id: 'svc-1', name: 'Updated Service', description: 'Updated description', pricingType: 'FIXED', fixedPrice: '2500.00', currency: 'ETB', imageMediaId: null, active: true, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1').send({
        name: 'Updated Service',
        fixedPrice: '2500.00',
      })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.service.name).toBe('Updated Service')
      expect(updateService).toHaveBeenCalledWith('svc-1', {
        name: 'Updated Service',
        fixedPrice: '2500.00',
      })
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/admin/services/svc-1').send({ name: 'Test' })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 404 when service not found', async () => {
      const error = new Error('Service not found')
      error.statusCode = 404
      updateService.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/nonexistent').send({
        name: 'Updated',
      })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 400 for invalid input', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1').send({
        name: '',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('returns 400 for empty update object', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1').send({})

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })

  describe('DELETE /admin/services/:id', () => {
    it('deactivates service for admin (safe deactivation)', async () => {
      updateServiceActiveStatus.mockResolvedValue({
        id: 'svc-1', name: 'Portrait Photography', active: false, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).delete('/admin/services/svc-1')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.service.active).toBe(false)
      expect(res.body.message).toBe('Service deactivated.')
      expect(updateServiceActiveStatus).toHaveBeenCalledWith('svc-1', false)
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).delete('/admin/services/svc-1')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 404 when service not found', async () => {
      const error = new Error('Service not found')
      error.statusCode = 404
      updateServiceActiveStatus.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).delete('/admin/services/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })
  })

  describe('PUT /admin/services/:id/active', () => {
    it('activates an inactive service', async () => {
      updateServiceActiveStatus.mockResolvedValue({
        id: 'svc-1', name: 'Portrait Photography', active: true, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1/active').send({ active: true })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.service.active).toBe(true)
      expect(updateServiceActiveStatus).toHaveBeenCalledWith('svc-1', true)
    })

    it('deactivates an active service', async () => {
      updateServiceActiveStatus.mockResolvedValue({
        id: 'svc-1', name: 'Portrait Photography', active: false, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1/active').send({ active: false })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.service.active).toBe(false)
      expect(updateServiceActiveStatus).toHaveBeenCalledWith('svc-1', false)
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/admin/services/svc-1/active').send({ active: true })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 404 when service not found', async () => {
      const error = new Error('Service not found')
      error.statusCode = 404
      updateServiceActiveStatus.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/nonexistent/active').send({ active: true })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 400 for invalid active field', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1/active').send({ active: 'true' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('returns 400 for missing active field', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/services/svc-1/active').send({})

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })
})

describe('POST /admin/services/upload', () => {
  const validFile = {
    buffer: Buffer.from('fake-image-data'),
  }

  beforeEach(() => {
    vi.resetAllMocks()
    validateImageFile.mockReturnValue(true)
    uploadImage.mockResolvedValue({
      publicId: 'test-service-public-id',
      url: 'http://cloudinary.com/service.jpg',
      secureUrl: 'https://cloudinary.com/service.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024 * 1024,
      width: 1920,
      height: 1080,
    })
    prisma.media.create.mockResolvedValue({
      id: 'media-1',
      publicId: 'test-service-public-id',
      url: 'http://cloudinary.com/service.jpg',
      secureUrl: 'https://cloudinary.com/service.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024 * 1024,
      width: 1920,
      height: 1080,
      kind: 'service',
      createdAt: new Date(),
    })
  })

  it('uploads image and creates Media record with kind service for admin', async () => {
    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/services/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(201)
    expect(res.body.ok).toBe(true)
    expect(res.body.media.mediaId).toBe('media-1')
    expect(res.body.media.secureUrl).toBe('https://cloudinary.com/service.jpg')
    expect(uploadImage).toHaveBeenCalledWith(validFile.buffer, expect.objectContaining({
      folder: 'sami-photography/services',
      public_id: expect.stringMatching(/^service_admin-1_\d+$/),
    }))
    expect(prisma.media.create).toHaveBeenCalledWith({
      data: {
        publicId: 'test-service-public-id',
        url: 'http://cloudinary.com/service.jpg',
        secureUrl: 'https://cloudinary.com/service.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024 * 1024,
        width: 1920,
        height: 1080,
        kind: 'service',
      },
    })
  })

  it('returns 400 when no image provided', async () => {
    validateImageFile.mockImplementation((file) => {
      if (!file) throw new Error('No image file provided.')
      return true
    })

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app).post('/admin/services/upload')

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Request Error')
    expect(validateImageFile).toHaveBeenCalledWith(undefined)
  })

  it('returns 400 for invalid MIME type', async () => {
    validateImageFile.mockImplementation(() => {
      throw new Error('Only JPEG, PNG, and WebP images are allowed.')
    })

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/services/upload')
      .attach('image', Buffer.from('fake'), 'test.gif')

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Request Error')
    expect(res.body.message).toBe('Only JPEG, PNG, and WebP images are allowed.')
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it('returns 403 for non-admin user', async () => {
    const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
    const res = await request(app)
      .post('/admin/services/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Forbidden')
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it('handles Cloudinary upload failure', async () => {
    uploadImage.mockRejectedValue(new Error('Cloudinary upload failed.'))

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/services/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Internal Server Error')
    expect(prisma.media.create).not.toHaveBeenCalled()
  })

  it('handles database creation failure and cleans up Cloudinary', async () => {
    prisma.media.create.mockRejectedValue(new Error('Database error'))

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/services/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Internal Server Error')
    expect(deleteImage).toHaveBeenCalledWith('test-service-public-id')
  })
})