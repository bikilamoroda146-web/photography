import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { getSharedApp } from '../helpers/shared-app.js'
import {
  makeAgent,
  getCsrfToken,
  setCsrfHeaders,
  createAdminFixture,
} from '../helpers/auth-test-helpers.js'
import { hashPassword } from '../../src/utils/password.js'

const ORIGIN = 'http://localhost:5173'

async function makeCustomerAgent() {
  const app = await getSharedApp()
  return request.agent(app)
}

async function createTestService(testPrisma, overrides = {}) {
  const service = await testPrisma.service.create({
    data: {
      name: 'Wedding Photography',
      description: 'Full day wedding coverage',
      pricingType: 'FIXED',
      fixedPrice: '1500.00',
      currency: 'ETB',
      active: true,
      ...overrides,
    },
  })
  testRegistry.register('service', service.id)
  return service
}

async function createBookingPayload(overrides = {}) {
  return {
    serviceName: 'Wedding Photography',
    preferredDate: '2026-12-15',
    preferredTime: '10:00',
    eventAddress: '123 Main Street',
    eventLocation: 'Studio A',
    guestCount: 50,
    specialRequests: 'Natural lighting please.',
    currency: 'ETB',
    ...overrides,
  }
}

async function registerBookingAndRelated(testPrisma, bookingId) {
  const booking = await testPrisma.booking.findUnique({
    where: { id: bookingId },
    include: { items: true, history: true },
  })
  if (booking) {
    testRegistry.register('booking', bookingId)
    for (const item of booking.items || []) {
      testRegistry.register('bookingItem', item.id)
    }
    for (const history of booking.history || []) {
      testRegistry.register('bookingStatusHistory', history.id)
    }
  }
}

async function createCustomerFixture(testPrisma, password = 'ValidPassword123') {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const email = `admin.booking.customer-${uniqueSuffix}@example.com`
  const passwordHash = await hashPassword(password)
  const user = await testPrisma.user.create({
    data: {
      email,
      passwordHash,
      role: 'CUSTOMER',
      emailVerifiedAt: new Date(),
    },
  })
  testRegistry.register('user', user.id)

  const profile = await testPrisma.customerProfile.findFirst({ where: { userId: user.id } })
  if (profile) testRegistry.register('customerProfile', profile.id)
  const settings = await testPrisma.customerSettings.findFirst({ where: { userId: user.id } })
  if (settings) testRegistry.register('customerSettings', settings.id)

  return { user, password, email }
}

async function loginCustomer(agent, email, password) {
  const csrfToken = await getCsrfToken(agent)
  const res = await setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/login')
    .send({ email, password })
  if (res.status !== 200) {
    throw new Error(`Customer login failed: ${res.status} ${JSON.stringify(res.body)}`)
  }
}

async function loginAsAdmin(adminAgent, adminUser) {
  const csrfToken = await getCsrfToken(adminAgent)
  const res = await setCsrfHeaders(adminAgent, csrfToken)
    .post('/api/auth/login')
    .send({ email: adminUser.email, password: adminUser.password })
  if (res.status !== 200) {
    throw new Error(`Admin login failed: ${res.status} ${JSON.stringify(res.body)}`)
  }
}

describe('Admin Booking Integration', () => {
  let agent
  let testPrisma

  beforeEach(async () => {
    const prisma = getTestPrisma()
    await prisma.bookingStatusHistory.deleteMany({})
    await prisma.bookingItem.deleteMany({})
    await prisma.booking.deleteMany({})
    await prisma.session.deleteMany({})
    await prisma.customerProfile.deleteMany({})
    await prisma.customerSettings.deleteMany({})
    await prisma.emailVerificationToken.deleteMany({})
    await prisma.passwordResetToken.deleteMany({})
    await prisma.user.deleteMany({ where: { role: 'CUSTOMER' } })
    await prisma.user.deleteMany({ where: { role: 'ADMIN' } })

    agent = await makeCustomerAgent()
    testPrisma = getTestPrisma()
  })

  async function setupAdminAndCustomer(suffix = '') {
    const adminUser = await createAdminFixture()
    testRegistry.registerAdmin(adminUser.id)
    await loginAsAdmin(agent, adminUser)

    const customerAgent = await makeCustomerAgent()
    const { user, password, email } = await createCustomerFixture(testPrisma)
    await loginCustomer(customerAgent, email, password)

    const service = await createTestService(testPrisma)

    const csrfToken = await getCsrfToken(customerAgent)
    const createRes = await setCsrfHeaders(customerAgent, csrfToken)
      .post('/api/customer/bookings')
      .send(await createBookingPayload())

    const bookingId = createRes.body.booking.id
    await registerBookingAndRelated(testPrisma, bookingId)

    return { agent, customerAgent, service, bookingId }
  }

  describe('GET /api/admin/bookings', () => {
    it('lists all bookings for admin', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .get('/api/admin/bookings')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.bookings.length).toBeGreaterThanOrEqual(1)
      expect(res.body.bookings.find(b => b.id === bookingId)).toBeDefined()
    })

    it('rejects customer access to admin endpoint', async () => {
      const { customerAgent } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .get('/api/admin/bookings')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('returns 401 when unauthenticated', async () => {
      await setupAdminAndCustomer()
      const unauthAgent = await makeCustomerAgent()
      const res = await unauthAgent.get('/api/admin/bookings').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })
  })

  describe('GET /api/admin/bookings/:id', () => {
    it('retrieves a booking by ID for admin', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .get(`/api/admin/bookings/${bookingId}`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.id).toBe(bookingId)
    })

    it('returns 404 for nonexistent booking', async () => {
      const { agent: adminAgent } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .get('/api/admin/bookings/00000000-0000-0000-0000-000000000000')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })
  })

  describe('PUT /api/admin/bookings/:id/status', () => {
    it('updates booking status and records history', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .put(`/api/admin/bookings/${bookingId}/status`)
        .set('Origin', ORIGIN)
        .send({ status: 'CONFIRMED' })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.status).toBe('CONFIRMED')

      await registerBookingAndRelated(testPrisma, bookingId)

      const history = await testPrisma.bookingStatusHistory.findFirst({
        where: { bookingId, status: 'CONFIRMED' },
      })
      expect(history).not.toBeNull()
      expect(history.changedByUserId).toBeDefined()
    })

    it('rejects invalid status transition', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .put(`/api/admin/bookings/${bookingId}/status`)
        .set('Origin', ORIGIN)
        .send({ status: 'CONFIRMED' })
      await registerBookingAndRelated(testPrisma, bookingId)

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .put(`/api/admin/bookings/${bookingId}/status`)
        .set('Origin', ORIGIN)
        .send({ status: 'PENDING' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Request Error')
    })

    it('rejects customer access to admin status endpoint', async () => {
      const { customerAgent, bookingId } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .put(`/api/admin/bookings/${bookingId}/status`)
        .set('Origin', ORIGIN)
        .send({ status: 'CONFIRMED' })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('rejects missing CSRF token on admin status update', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const res = await adminAgent
        .put(`/api/admin/bookings/${bookingId}/status`)
        .set('Origin', ORIGIN)
        .send({ status: 'CONFIRMED' })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })
  })

  describe('PUT /api/admin/bookings/:id/details', () => {
    it('updates booking details for admin', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .put(`/api/admin/bookings/${bookingId}/details`)
        .set('Origin', ORIGIN)
        .send({
          eventAddress: '789 Admin Street',
          guestCount: 30,
          specialRequests: 'Admin updated requests.',
        })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.eventAddress).toBe('789 Admin Street')
      expect(res.body.booking.guestCount).toBe(30)
      expect(res.body.booking.specialRequests).toBe('Admin updated requests.')
    })

    it('returns 404 for nonexistent booking', async () => {
      const { agent: adminAgent } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .put('/api/admin/bookings/00000000-0000-0000-0000-000000000000/details')
        .set('Origin', ORIGIN)
        .send({ eventAddress: 'New Address' })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Request Error')
    })

    it('returns 400 for invalid input', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const res = await setCsrfHeaders(adminAgent, await getCsrfToken(adminAgent))
        .put(`/api/admin/bookings/${bookingId}/details`)
        .set('Origin', ORIGIN)
        .send({ preferredDate: 'not-a-date' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })
  })

  describe('Security', () => {
    it('rejects invalid origin on admin endpoints', async () => {
      const { agent: adminAgent, bookingId } = await setupAdminAndCustomer()

      const csrfToken = await getCsrfToken(adminAgent)
      const res = await setCsrfHeaders(adminAgent, csrfToken)
        .get(`/api/admin/bookings/${bookingId}`)
        .set('Origin', 'http://evil.com')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })
})
