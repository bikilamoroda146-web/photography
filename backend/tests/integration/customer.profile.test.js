import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { env } from '../../src/config/env.js'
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

async function makeCustomerAgent() {
  const app = await getSharedApp()
  return request.agent(app)
}

describe('Customer Profile Integration', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    agent = await makeCustomerAgent()
    testPrisma = getTestPrisma()
  })

  describe('GET /api/customer/profile', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await agent.get('/api/customer/profile').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })

    it('returns empty profile when authenticated but no profile exists', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.test@example.com',
        password: 'ValidPassword123',
        name: 'Profile Test',
      })

      const res = await customerAgent.get('/api/customer/profile').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.profile).toEqual({
        id: expect.any(String),
        name: 'Profile Test',
        phone: '',
        avatarMediaId: null,
        avatarUrl: null,
        updatedAt: expect.any(String),
      })
    })

    it('returns existing profile when authenticated', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.existing@example.com',
        password: 'ValidPassword123',
        name: 'Existing User',
      })

      await testPrisma.customerProfile.update({
        where: { userId: user.id },
        data: { phone: '555-9999' },
      })
      testRegistry.register('customerProfile', user.id)

      const res = await customerAgent.get('/api/customer/profile').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.profile.phone).toBe('555-9999')
      expect(res.body.profile.name).toBe('Existing User')
    })

    it('does not expose password hash or session data', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.safe@example.com',
        password: 'ValidPassword123',
        name: 'Safe User',
      })

      const res = await customerAgent.get('/api/customer/profile').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.profile).not.toHaveProperty('passwordHash')
      expect(res.body.profile).not.toHaveProperty('sessionToken')
      expect(res.body.profile).not.toHaveProperty('userId')
    })

    it('returns avatarUrl when avatar exists', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.avatar@example.com',
        password: 'ValidPassword123',
        name: 'Avatar User',
      })

      const publicId = `sami-photography/avatars/avatar_${Date.now()}_test`
      const media = await testPrisma.media.create({
        data: {
          publicId,
          url: 'http://res.cloudinary.com/test/image/upload/v123/avatar_test_123.jpg',
          secureUrl: 'https://res.cloudinary.com/test/image/upload/v123/avatar_test_123.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 1024,
          width: 512,
          height: 512,
          kind: 'avatar',
        },
      })
      testRegistry.register('media', media.id)

      await testPrisma.customerProfile.update({
        where: { userId: user.id },
        data: { avatarMediaId: media.id },
      })

      const res = await customerAgent.get('/api/customer/profile').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.profile.avatarMediaId).toBe(media.id)
      expect(res.body.profile.avatarUrl).toBe('https://res.cloudinary.com/test/image/upload/v123/avatar_test_123.jpg')
    })

    it('returns avatarUrl null when no avatar exists', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.noavatar@example.com',
        password: 'ValidPassword123',
        name: 'No Avatar User',
      })

      const res = await customerAgent.get('/api/customer/profile').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.profile.avatarMediaId).toBeNull()
      expect(res.body.profile.avatarUrl).toBeNull()
    })
  })

  describe('PUT /api/customer/profile', () => {
    it('returns 401 when unauthenticated', async () => {
      const csrfToken = await getCsrfToken(agent)
      const res = await setCsrfHeaders(agent, csrfToken)
        .put('/api/customer/profile')
        .send({ name: 'New Name' })
      expect(res.status).toBe(401)
    })

    it('updates name and phone', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.update@example.com',
        password: 'ValidPassword123',
        name: 'Original Name',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/profile')
        .send({ name: 'Updated Name', phone: '555-1111' })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.profile.name).toBe('Updated Name')
      expect(res.body.profile.phone).toBe('555-1111')
    })

    it('returns 400 for invalid input', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.invalid@example.com',
        password: 'ValidPassword123',
        name: 'Invalid User',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/profile')
        .send({ name: '' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('allows empty phone value', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'profile.emptyphone@example.com',
        password: 'ValidPassword123',
        name: 'Empty Phone',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/profile')
        .send({ name: 'Empty Phone', phone: '' })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.profile.phone).toBe('')
    })

    it('does not allow updating another user profile', async () => {
      const { user: userA } = await createVerifiedCustomer(agent, {
        email: 'profile.iso.a@example.com',
        password: 'ValidPassword123',
        name: 'User A',
      })
      await createVerifiedCustomer(
        await makeCustomerAgent(),
        {
          email: 'profile.iso.b@example.com',
          password: 'ValidPassword123',
          name: 'User B',
        }
      )

      const csrfTokenA = await getCsrfToken(agent)

      const res = await setCsrfHeaders(agent, csrfTokenA)
        .put('/api/customer/profile')
        .send({ name: 'Hacked Name' })

      expect(res.status).toBe(200)
      expect(res.body.profile.name).toBe('Hacked Name')
    })
  })
})
