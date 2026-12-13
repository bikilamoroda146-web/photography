import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../../../src/services/portfolioService.js', () => ({
  getPublicPortfolioProjects: vi.fn(),
  getAdminPortfolioProjects: vi.fn(),
  getAdminPortfolioProjectById: vi.fn(),
  createPortfolioProject: vi.fn(),
  updatePortfolioProject: vi.fn(),
  updatePortfolioPublishedStatus: vi.fn(),
  bulkUpdatePortfolioPublishedStatus: vi.fn(),
  deletePortfolioProject: vi.fn(),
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

import portfolioRouter from '../../../src/routes/portfolio.js'
import {
  getPublicPortfolioProjects,
  getAdminPortfolioProjects,
  getAdminPortfolioProjectById,
  createPortfolioProject,
  updatePortfolioProject,
  updatePortfolioPublishedStatus,
  bulkUpdatePortfolioPublishedStatus,
  deletePortfolioProject,
} from '../../../src/services/portfolioService.js'
import { validateImageFile, uploadImage, deleteImage } from '../../../src/services/cloudinaryService.js'
import { prisma } from '../../../src/lib/prisma.js'

function createAppWithUser(user) {
  const app = express()
  app.use(express.json())
  app.use((req, res, next) => {
    req.user = user
    next()
  })
  app.use(portfolioRouter)
  return app
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('Portfolio Routes', () => {
  describe('GET /portfolio (public)', () => {
    it('returns published projects without authentication', async () => {
      getPublicPortfolioProjects.mockResolvedValue([
        { id: 'photo-1', title: 'Published Project', category: 'Portraits', published: true, featured: false, mediaId: null, description: 'Desc', createdAt: new Date(), updatedAt: new Date() },
      ])

      const app = createAppWithUser(null)
      const res = await request(app).get('/portfolio')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.projects).toHaveLength(1)
      expect(getPublicPortfolioProjects).toHaveBeenCalled()
    })

    it('returns 500 for unexpected service errors', async () => {
      const error = new Error('Database connection failed')
      getPublicPortfolioProjects.mockRejectedValue(error)

      const app = createAppWithUser(null)
      const res = await request(app).get('/portfolio')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })

  describe('GET /admin/portfolio', () => {
    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/admin/portfolio')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns all projects including unpublished for admin', async () => {
      getAdminPortfolioProjects.mockResolvedValue([
        { id: 'photo-1', title: 'Published Project', published: true },
        { id: 'photo-2', title: 'Draft Project', published: false },
      ])

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/portfolio')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.projects).toHaveLength(2)
    })
  })

  describe('GET /admin/portfolio/:id', () => {
    it('returns a project by id for admin', async () => {
      getAdminPortfolioProjectById.mockResolvedValue({
        id: 'photo-1', title: 'Test Project', category: 'Portraits', published: true, featured: false, mediaId: null, description: 'Desc', createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/portfolio/photo-1')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(getAdminPortfolioProjectById).toHaveBeenCalledWith('photo-1')
    })

    it('returns 404 when project does not exist', async () => {
      const error = new Error('Portfolio project not found')
      error.statusCode = 404
      getAdminPortfolioProjectById.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).get('/admin/portfolio/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).get('/admin/portfolio/photo-1')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })
  })

  describe('POST /admin/portfolio', () => {
    it('creates a project and returns 201 for admin', async () => {
      createPortfolioProject.mockResolvedValue({
        id: 'photo-new', title: 'New Project', description: 'Description', category: 'Portraits', mediaId: '550e8400-e29b-41d4-a716-446655440000', published: false, featured: false, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).post('/admin/portfolio').send({
        title: 'New Project',
        description: 'Description',
        category: 'Portraits',
        mediaId: '550e8400-e29b-41d4-a716-446655440000',
      })

      expect(res.status).toBe(201)
      expect(res.body.ok).toBe(true)
      expect(res.body.project.title).toBe('New Project')
      expect(createPortfolioProject).toHaveBeenCalledWith({
        title: 'New Project',
        description: 'Description',
        category: 'Portraits',
        mediaId: '550e8400-e29b-41d4-a716-446655440000',
        published: false,
        featured: false,
      })
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).post('/admin/portfolio').send({
        title: 'New Project',
        description: 'Description',
        category: 'Portraits',
      })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 400 for invalid input', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).post('/admin/portfolio').send({
        title: '',
        category: 'Portraits',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
      expect(createPortfolioProject).not.toHaveBeenCalled()
    })

    it('returns 400 for invalid mediaId format', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).post('/admin/portfolio').send({
        title: 'Test',
        description: 'Description',
        category: 'Portraits',
        mediaId: 'not-a-uuid',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })

  describe('PUT /admin/portfolio/:id', () => {
    it('updates project details for admin', async () => {
      updatePortfolioProject.mockResolvedValue({
        id: 'photo-1', title: 'Updated Project', description: 'Updated', category: 'Portraits', mediaId: '550e8400-e29b-41d4-a716-446655440000', published: true, featured: false, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1').send({
        title: 'Updated Project',
        mediaId: '550e8400-e29b-41d4-a716-446655440000',
      })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.project.title).toBe('Updated Project')
      expect(updatePortfolioProject).toHaveBeenCalledWith('photo-1', {
        title: 'Updated Project',
        mediaId: '550e8400-e29b-41d4-a716-446655440000',
      })
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/admin/portfolio/photo-1').send({ title: 'Test' })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 404 when project not found', async () => {
      const error = new Error('Portfolio project not found')
      error.statusCode = 404
      updatePortfolioProject.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/nonexistent').send({
        title: 'Updated',
      })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 400 for invalid input', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1').send({
        title: '',
      })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('returns 400 for empty update object', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1').send({})

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })

  describe('PUT /admin/portfolio/:id/published', () => {
    it('publishes an unpublished project', async () => {
      updatePortfolioPublishedStatus.mockResolvedValue({
        id: 'photo-1', title: 'Test Project', published: true, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1/published').send({ published: true })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.project.published).toBe(true)
      expect(updatePortfolioPublishedStatus).toHaveBeenCalledWith('photo-1', true)
    })

    it('unpublishes a published project', async () => {
      updatePortfolioPublishedStatus.mockResolvedValue({
        id: 'photo-1', title: 'Test Project', published: false, createdAt: new Date(), updatedAt: new Date(),
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1/published').send({ published: false })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.project.published).toBe(false)
      expect(updatePortfolioPublishedStatus).toHaveBeenCalledWith('photo-1', false)
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/admin/portfolio/photo-1/published').send({ published: true })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 404 when project not found', async () => {
      const error = new Error('Portfolio project not found')
      error.statusCode = 404
      updatePortfolioPublishedStatus.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/nonexistent/published').send({ published: true })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 400 for invalid published field', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1/published').send({ published: 'true' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('returns 400 for missing published field', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/photo-1/published').send({})

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })

  describe('PUT /admin/portfolio/bulk-published', () => {
    it('publishes all eligible projects for admin and returns updated count', async () => {
      bulkUpdatePortfolioPublishedStatus.mockResolvedValue({ updated: 3, published: true })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/bulk-published').send({ published: true })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true, updated: 3, published: true })
      expect(bulkUpdatePortfolioPublishedStatus).toHaveBeenCalledWith(true)
      expect(updatePortfolioProject).not.toHaveBeenCalled()
    })

    it('unpublishes all published projects for admin and returns updated count', async () => {
      bulkUpdatePortfolioPublishedStatus.mockResolvedValue({ updated: 2, published: false })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/bulk-published').send({ published: false })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true, updated: 2, published: false })
      expect(bulkUpdatePortfolioPublishedStatus).toHaveBeenCalledWith(false)
    })

    it('returns updated 0 for an empty or already-updated portfolio', async () => {
      bulkUpdatePortfolioPublishedStatus.mockResolvedValue({ updated: 0, published: true })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/bulk-published').send({ published: true })

      expect(res.status).toBe(200)
      expect(res.body.updated).toBe(0)
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).put('/admin/portfolio/bulk-published').send({ published: true })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
      expect(bulkUpdatePortfolioPublishedStatus).not.toHaveBeenCalled()
    })

    it('returns 400 for invalid published values', async () => {
      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })

      const stringRes = await request(app).put('/admin/portfolio/bulk-published').send({ published: 'true' })
      expect(stringRes.status).toBe(400)
      expect(stringRes.body.error).toBe('Bad Request')

      const missingRes = await request(app).put('/admin/portfolio/bulk-published').send({})
      expect(missingRes.status).toBe(400)

      const extraRes = await request(app).put('/admin/portfolio/bulk-published').send({ published: true, extra: 1 })
      expect(extraRes.status).toBe(400)

      expect(bulkUpdatePortfolioPublishedStatus).not.toHaveBeenCalled()
    })

    it('returns 500 for database failures', async () => {
      bulkUpdatePortfolioPublishedStatus.mockRejectedValue(new Error('Database error'))

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).put('/admin/portfolio/bulk-published').send({ published: true })

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })

  describe('DELETE /admin/portfolio/:id', () => {
    it('deletes a project for admin', async () => {
      deletePortfolioProject.mockResolvedValue({
        ok: true, message: 'Portfolio project deleted.',
      })

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).delete('/admin/portfolio/photo-1')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.message).toBe('Portfolio project deleted.')
      expect(deletePortfolioProject).toHaveBeenCalledWith('photo-1')
    })

    it('returns 403 for non-admin users', async () => {
      const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
      const res = await request(app).delete('/admin/portfolio/photo-1')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 404 when project not found', async () => {
      const error = new Error('Portfolio project not found')
      error.statusCode = 404
      deletePortfolioProject.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).delete('/admin/portfolio/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 500 for database failure', async () => {
      const error = new Error('Database error')
      deletePortfolioProject.mockRejectedValue(error)

      const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
      const res = await request(app).delete('/admin/portfolio/photo-1')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })
})

describe('POST /admin/portfolio/upload', () => {
  const validFile = {
    fieldname: 'image',
    originalname: 'test.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: 1024 * 1024,
    buffer: Buffer.from('fake-image-data'),
  }

  beforeEach(() => {
    vi.resetAllMocks()
    validateImageFile.mockReturnValue(true)
    uploadImage.mockResolvedValue({
      publicId: 'test-public-id',
      url: 'http://cloudinary.com/test.jpg',
      secureUrl: 'https://cloudinary.com/test.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024 * 1024,
      width: 1920,
      height: 1080,
    })
    prisma.media.create.mockResolvedValue({
      id: 'media-1',
      publicId: 'test-public-id',
      url: 'http://cloudinary.com/test.jpg',
      secureUrl: 'https://cloudinary.com/test.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024 * 1024,
      width: 1920,
      height: 1080,
      kind: 'photo',
      createdAt: new Date(),
    })
  })

  function createAppWithUser(user) {
    const app = express()
    app.use(express.json())
    app.use((req, res, next) => {
      req.user = user
      next()
    })
    app.use(portfolioRouter)
    return app
  }

  it('uploads image and creates Media record for admin', async () => {
    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/portfolio/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(201)
    expect(res.body.ok).toBe(true)
    expect(res.body.media).toBeDefined()
    expect(res.body.media.mediaId).toBe('media-1')
    expect(res.body.media.publicId).toBe('test-public-id')
    expect(res.body.media.secureUrl).toBe('https://cloudinary.com/test.jpg')
    expect(validateImageFile).toHaveBeenCalled()
    expect(uploadImage).toHaveBeenCalledWith(validFile.buffer, expect.objectContaining({
      folder: 'sami-photography/portfolio',
      public_id: expect.stringMatching(/^portfolio_admin-1_\d+$/),
    }))
    expect(prisma.media.create).toHaveBeenCalledWith({
      data: {
        publicId: 'test-public-id',
        url: 'http://cloudinary.com/test.jpg',
        secureUrl: 'https://cloudinary.com/test.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024 * 1024,
        width: 1920,
        height: 1080,
        kind: 'photo',
      },
    })
  })

  it('returns 400 when no image provided', async () => {
    validateImageFile.mockImplementation((file) => {
      if (!file) throw new Error('No image file provided.')
      return true
    })

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app).post('/admin/portfolio/upload')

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
      .post('/admin/portfolio/upload')
      .attach('image', Buffer.from('fake'), 'test.gif')

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Request Error')
    expect(res.body.message).toBe('Only JPEG, PNG, and WebP images are allowed.')
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it('returns 400 for file exceeding size limit', async () => {
    validateImageFile.mockImplementation(() => {
      throw new Error('Image file must be smaller than 5 MB.')
    })

    const largeFile = {
      ...validFile,
      size: 10 * 1024 * 1024,
      buffer: Buffer.alloc(10 * 1024 * 1024),
    }

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/portfolio/upload')
      .attach('image', largeFile.buffer, 'large.jpg')

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Request Error')
    expect(res.body.message).toBe('Image file must be smaller than 5 MB.')
  })

  it('returns 403 for unauthenticated request', async () => {
    const app = express()
    app.use(express.json())
    app.use(portfolioRouter)
    const res = await request(app)
      .post('/admin/portfolio/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Forbidden')
  })

  it('returns 403 for non-admin user', async () => {
    const app = createAppWithUser({ id: 'user-1', role: 'CUSTOMER' })
    const res = await request(app)
      .post('/admin/portfolio/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Forbidden')
  })

  it('handles Cloudinary upload failure', async () => {
    uploadImage.mockRejectedValue(new Error('Cloudinary upload failed.'))

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/portfolio/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Internal Server Error')
    expect(prisma.media.create).not.toHaveBeenCalled()
  })

  it('handles database creation failure and cleans up Cloudinary', async () => {
    prisma.media.create.mockRejectedValue(new Error('Database error'))

    const app = createAppWithUser({ id: 'admin-1', role: 'ADMIN' })
    const res = await request(app)
      .post('/admin/portfolio/upload')
      .attach('image', validFile.buffer, 'test.jpg')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Internal Server Error')
    expect(deleteImage).toHaveBeenCalledWith('test-public-id')
  })
})