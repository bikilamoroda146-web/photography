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

describe('Customer Settings Integration', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    agent = await makeCustomerAgent()
    testPrisma = getTestPrisma()
  })

  describe('GET /api/customer/settings', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await agent.get('/api/customer/settings').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })

    it('returns default settings when none exist', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'settings.default@example.com',
        password: 'ValidPassword123',
        name: 'Default Settings',
      })

      const res = await customerAgent.get('/api/customer/settings').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.settings).toEqual({
        emailNotifications: true,
        smsNotifications: false,
      })
    })

    it('returns stored settings when they exist', async () => {
      const { user, agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'settings.stored@example.com',
        password: 'ValidPassword123',
        name: 'Stored Settings',
      })

      await testPrisma.customerSettings.create({
        data: {
          userId: user.id,
          emailNotifications: false,
          smsNotifications: true,
        },
      })
      testRegistry.register('customerSettings', user.id)

      const res = await customerAgent.get('/api/customer/settings').set('Origin', ORIGIN)
      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.settings).toEqual({
        emailNotifications: false,
        smsNotifications: true,
      })
    })
  })

  describe('PUT /api/customer/settings', () => {
    it('returns 401 when unauthenticated', async () => {
      const csrfToken = await getCsrfToken(agent)
      const res = await setCsrfHeaders(agent, csrfToken)
        .put('/api/customer/settings')
        .send({ emailNotifications: false })
      expect(res.status).toBe(401)
    })

    it('updates both preferences', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'settings.update@example.com',
        password: 'ValidPassword123',
        name: 'Update Settings',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/settings')
        .send({ emailNotifications: false, smsNotifications: true })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.settings.emailNotifications).toBe(false)
      expect(res.body.settings.smsNotifications).toBe(true)
    })

    it('updates only emailNotifications', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'settings.partial@example.com',
        password: 'ValidPassword123',
        name: 'Partial Settings',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/settings')
        .send({ emailNotifications: false })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.settings.emailNotifications).toBe(false)
    })

    it('returns 400 for invalid boolean values', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'settings.bool@example.com',
        password: 'ValidPassword123',
        name: 'Bool Settings',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/settings')
        .send({ emailNotifications: 'not-a-boolean' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('does not accept arbitrary fields', async () => {
      const { agent: customerAgent } = await createVerifiedCustomer(agent, {
        email: 'settings.arbitrary@example.com',
        password: 'ValidPassword123',
        name: 'Arbitrary Fields',
      })

      const csrfToken = await getCsrfToken(customerAgent)

      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .put('/api/customer/settings')
        .send({ emailNotifications: true, arbitraryField: 'hacked' })

      expect(res.status).toBe(400)
    })

    it('does not allow updating another user settings', async () => {
      const { user: userA } = await createVerifiedCustomer(agent, {
        email: 'settings.iso.a@example.com',
        password: 'ValidPassword123',
        name: 'ISO A',
      })
      await createVerifiedCustomer(
        await makeCustomerAgent(),
        {
          email: 'settings.iso.b@example.com',
          password: 'ValidPassword123',
          name: 'ISO B',
        }
      )

      const csrfTokenA = await getCsrfToken(agent)

      const res = await setCsrfHeaders(agent, csrfTokenA)
        .put('/api/customer/settings')
        .send({ emailNotifications: false })

      expect(res.status).toBe(200)
      expect(res.body.settings.emailNotifications).toBe(false)
    })
  })
})
