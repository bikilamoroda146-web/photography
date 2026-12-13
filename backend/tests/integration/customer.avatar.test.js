import { describe, it, expect, beforeEach, vi } from 'vitest'
import { randomUUID } from 'crypto'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { env } from '../../src/config/env.js'
import { cloudinary } from '../../src/config/cloudinary.js'
import { getSharedApp } from '../helpers/shared-app.js'
import {
  makeAgent,
  getCsrfToken,
  setCsrfHeaders,
  createVerifiedCustomer,
} from '../helpers/auth-test-helpers.js'

const ORIGIN = 'http://localhost:5173'
const CSRF_COOKIE_NAME = env.CSRF_COOKIE_NAME
const CSRF_HEADER_NAME = env.CSRF_HEADER_NAME

const mockUploadStream = cloudinary.uploader.upload_stream
const mockDestroy = cloudinary.uploader.destroy

vi.mock('../../src/config/cloudinary.js', () => {
  return {
    cloudinary: {
      uploader: {
        upload_stream: vi.fn(),
        destroy: vi.fn(),
      },
    },
    isCloudinaryConfigured: vi.fn(() => true),
  }
})

async function makeCustomerAgent() {
  const app = await getSharedApp()
  return request.agent(app)
}

function mockSuccessfulUpload() {
  mockUploadStream.mockImplementation((options, callback) => {
    const publicId = options?.public_id || `avatar_test_${randomUUID()}`
    const stream = {
      end: vi.fn((data) => {
        callback(null, {
          public_id: publicId,
          url: `http://res.cloudinary.com/test/image/upload/v123/${publicId}.jpg`,
          secure_url: `https://res.cloudinary.com/test/image/upload/v123/${publicId}.jpg`,
          format: 'jpg',
          bytes: 1024,
          width: 512,
          height: 512,
        })
      }),
    }
    return stream
  })
}

function registerMediaId(mediaId) {
  if (mediaId) {
    testRegistry.register('media', mediaId)
  }
}

function mockFailedUpload() {
  mockUploadStream.mockImplementation((options, callback) => {
    const stream = {
      end: vi.fn((data) => {
        callback(new Error('Upload error'), null)
      }),
    }
    return stream
  })
}

describe('Customer Avatar Integration', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    agent = await makeCustomerAgent()
    testPrisma = getTestPrisma()
    vi.resetAllMocks()
    mockDestroy.mockResolvedValue({ result: 'ok' })
  })

  describe('POST /api/customer/avatar', () => {
    it('returns 401 when unauthenticated', async () => {
      const csrfToken = await getCsrfToken(agent)
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('fake-image'), 'test.jpg')
      expect(res.status).toBe(401)
    })

    it('uploads valid JPEG image successfully', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.jpeg@example.com',
        password: 'ValidPassword123',
        name: 'JPEG User',
      })
      mockSuccessfulUpload()

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('fake-jpeg-data'), {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.avatar.mediaId).toBeDefined()
      registerMediaId(res.body.avatar?.mediaId)
      expect(res.body.avatar.url).toContain('cloudinary.com')
      expect(res.body.avatar.publicId).toBeDefined()
    })

    it('uploads valid PNG image successfully', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.png@example.com',
        password: 'ValidPassword123',
        name: 'PNG User',
      })
      mockSuccessfulUpload()

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('fake-png-data'), {
          filename: 'test.png',
          contentType: 'image/png',
        })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      registerMediaId(res.body.avatar?.mediaId)
    })

    it('uploads valid WebP image successfully', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.webp@example.com',
        password: 'ValidPassword123',
        name: 'WebP User',
      })
      mockSuccessfulUpload()

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('fake-webp-data'), {
          filename: 'test.webp',
          contentType: 'image/webp',
        })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      registerMediaId(res.body.avatar?.mediaId)
    })

    it('rejects unsupported image type', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.gif@example.com',
        password: 'ValidPassword123',
        name: 'GIF User',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('fake-gif-data'), {
          filename: 'test.gif',
          contentType: 'image/gif',
        })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('rejects file over size limit', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.large@example.com',
        password: 'ValidPassword123',
        name: 'Large File',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.alloc(6 * 1024 * 1024), {
          filename: 'large.jpg',
          contentType: 'image/jpeg',
        })

      expect(res.status).toBe(400)
    })

    it('rejects missing file', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.nofile@example.com',
        password: 'ValidPassword123',
        name: 'No File',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')

      expect(res.status).toBe(400)
    })

    it('replaces existing avatar and deletes old Cloudinary asset', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.replace@example.com',
        password: 'ValidPassword123',
        name: 'Replace User',
      })

      // First upload
      mockSuccessfulUpload()
      const csrfToken1 = await getCsrfToken(customerAgent)
      const res1 = await setCsrfHeaders(customerAgent, csrfToken1)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('first-image'), {
          filename: 'first.jpg',
          contentType: 'image/jpeg',
        })
      expect(res1.status).toBe(200)

      // Get the first media ID
      const profile1 = await testPrisma.customerProfile.findUnique({
        where: { userId: user.id },
      })
      const firstMediaId = profile1.avatarMediaId
      registerMediaId(firstMediaId)
      const firstMedia = await testPrisma.media.findUnique({ where: { id: firstMediaId } })

      // Second upload (replacement)
      mockSuccessfulUpload()
      mockDestroy.mockResolvedValue({ result: 'ok' })
      const csrfToken2 = await getCsrfToken(customerAgent)
      const res2 = await setCsrfHeaders(customerAgent, csrfToken2)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('second-image'), {
          filename: 'second.jpg',
          contentType: 'image/jpeg',
        })

      expect(res2.status).toBe(200)
      expect(res2.body.ok).toBe(true)
      registerMediaId(res2.body.avatar?.mediaId)

      // Verify old media was deleted from DB
      const oldMedia = await testPrisma.media.findUnique({ where: { id: firstMediaId } })
      expect(oldMedia).toBeNull()

      // Verify old Cloudinary asset was deleted
      expect(mockDestroy).toHaveBeenCalledWith(firstMedia.publicId)

      // Verify new media exists
      const newMedia = await testPrisma.media.findFirst({
        where: { publicId: { startsWith: 'avatar_' } },
      })
      expect(newMedia).not.toBeNull()
    })

    it('handles Cloudinary upload failure', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.fail@example.com',
        password: 'ValidPassword123',
        name: 'Fail User',
      })
      mockFailedUpload()

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('fake-image'), {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        })

      expect(res.status).toBe(500)
    })
  })

  describe('DELETE /api/customer/avatar', () => {
    it('returns 401 when unauthenticated', async () => {
      const csrfToken = await getCsrfToken(agent)
      const res = await setCsrfHeaders(agent, csrfToken)
        .delete('/api/customer/avatar')
      expect(res.status).toBe(401)
    })

    it('returns ok when no avatar exists', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.noavatar@example.com',
        password: 'ValidPassword123',
        name: 'No Avatar',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .delete('/api/customer/avatar')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
    })

    it('deletes avatar and unlinks from profile', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.delete@example.com',
        password: 'ValidPassword123',
        name: 'Delete User',
      })

      // First upload an avatar
      mockSuccessfulUpload()
      const csrfToken1 = await getCsrfToken(customerAgent)
      await setCsrfHeaders(customerAgent, csrfToken1)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('image-data'), {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        })

      const profile = await testPrisma.customerProfile.findUnique({
        where: { userId: user.id },
      })
      expect(profile.avatarMediaId).not.toBeNull()
      registerMediaId(profile.avatarMediaId)

      // Now delete it
      mockDestroy.mockResolvedValue({ result: 'ok' })
      const csrfToken2 = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken2)
        .delete('/api/customer/avatar')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)

      // Verify avatar is unlinked
      const updatedProfile = await testPrisma.customerProfile.findUnique({
        where: { userId: user.id },
      })
      expect(updatedProfile.avatarMediaId).toBeNull()

      // Verify media record is deleted
      const media = await testPrisma.media.findUnique({ where: { id: profile.avatarMediaId } })
      expect(media).toBeNull()

      // Verify Cloudinary deletion was called
      expect(mockDestroy).toHaveBeenCalled()
    })

    it('handles Cloudinary deletion failure gracefully', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'avatar.cloudfail@example.com',
        password: 'ValidPassword123',
        name: 'Cloud Fail',
      })

      mockSuccessfulUpload()
      const csrfToken1 = await getCsrfToken(customerAgent)
      await setCsrfHeaders(customerAgent, csrfToken1)
        .post('/api/customer/avatar')
        .attach('avatar', Buffer.from('image-data'), {
          filename: 'test.jpg',
          contentType: 'image/jpeg',
        })

      const profile = await testPrisma.customerProfile.findUnique({
        where: { userId: user.id },
      })
      registerMediaId(profile.avatarMediaId)

      // Cloudinary deletion fails but DB deletion should still succeed
      mockDestroy.mockRejectedValue(new Error('Cloudinary down'))
      const csrfToken2 = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken2)
        .delete('/api/customer/avatar')

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)

      const updatedProfile = await testPrisma.customerProfile.findUnique({
        where: { userId: user.id },
      })
      expect(updatedProfile.avatarMediaId).toBeNull()
    })
  })
})
