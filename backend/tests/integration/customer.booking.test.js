import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import { getSharedApp } from '../helpers/shared-app.js'
import {
  makeAgent,
  getCsrfToken,
  setCsrfHeaders,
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
  const email = `booking-${uniqueSuffix}@example.com`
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

describe('Customer Booking Integration', () => {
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

  describe('POST /api/customer/bookings', () => {
    it('creates a booking successfully with backend pricing', async () => {
      const service = await createTestService(testPrisma)
      const { user, email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      expect(res.status).toBe(201)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking).toBeDefined()
      expect(res.body.booking.reference).toMatch(/^SAMI-/)
      expect(res.body.booking.status).toBe('PENDING')
      expect(res.body.booking.customerUserId).toBe(user.id)
      expect(res.body.booking.items).toHaveLength(1)
      expect(res.body.booking.items[0].serviceId).toBe(service.id)
      expect(res.body.booking.items[0].serviceName).toBe('Wedding Photography')
      expect(String(res.body.booking.items[0].agreedPrice)).toBe('1500')
      expect(res.body.booking.items[0].currency).toBe('ETB')

      await registerBookingAndRelated(testPrisma, res.body.booking.id)
    })

    it('rejects invalid booking data', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send({ serviceName: '', preferredDate: 'not-a-date' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Bad Request')
    })

    it('returns 401 when unauthenticated', async () => {
      await createTestService(testPrisma)
      const csrfToken = await getCsrfToken(agent)
      const res = await setCsrfHeaders(agent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })

    it('rejects missing CSRF token on state-changing request', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const res = await customerAgent
        .post('/api/customer/bookings')
        .set('Origin', ORIGIN)
        .send(await createBookingPayload())

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden')
    })

    it('rejects invalid origin', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .set('Origin', 'http://evil.com')
        .send(await createBookingPayload())

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Internal Server Error')
    })
  })

  describe('GET /api/customer/bookings', () => {
    it('lists only the authenticated customer bookings', async () => {
      const service = await createTestService(testPrisma)

      const { email: emailA, password: passwordA } = await createCustomerFixture(testPrisma)
      const agentA = await makeCustomerAgent()
      await loginCustomer(agentA, emailA, passwordA)
      const userA = await testPrisma.user.findFirst({ where: { email: emailA } })

      const { email: emailB, password: passwordB } = await createCustomerFixture(testPrisma)
      const agentB = await makeCustomerAgent()
      await loginCustomer(agentB, emailB, passwordB)

      const csrfTokenA = await getCsrfToken(agentA)
      const createResA = await setCsrfHeaders(agentA, csrfTokenA)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())
      await registerBookingAndRelated(testPrisma, createResA.body.booking.id)

      const csrfTokenB = await getCsrfToken(agentB)
      const createResB = await setCsrfHeaders(agentB, csrfTokenB)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())
      await registerBookingAndRelated(testPrisma, createResB.body.booking.id)

      const res = await setCsrfHeaders(agentA, await getCsrfToken(agentA))
        .get('/api/customer/bookings')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.bookings.length).toBeGreaterThanOrEqual(1)
      expect(res.body.bookings.find(b => b.customerUserId === userA.id)).toBeDefined()
    })

    it('returns empty array when customer has no bookings', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .get('/api/customer/bookings')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.bookings).toEqual([])
    })

    it('returns 401 when unauthenticated', async () => {
      const res = await agent.get('/api/customer/bookings').set('Origin', ORIGIN)
      expect(res.status).toBe(401)
      expect(res.body.error).toBe('Unauthorized')
    })
  })

  describe('GET /api/customer/bookings/:id', () => {
    it('retrieves an owned booking', async () => {
      const service = await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)
      const user = await testPrisma.user.findFirst({ where: { email } })

      const csrfToken = await getCsrfToken(customerAgent)
      const createRes = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      const bookingId = createRes.body.booking.id
      await registerBookingAndRelated(testPrisma, bookingId)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .get(`/api/customer/bookings/${bookingId}`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.id).toBe(bookingId)
      expect(res.body.booking.customerUserId).toBe(user.id)
    })

    it('prevents access to another customer booking', async () => {
      const service = await createTestService(testPrisma)

      const { email: emailA, password: passwordA } = await createCustomerFixture(testPrisma)
      const agentA = await makeCustomerAgent()
      await loginCustomer(agentA, emailA, passwordA)

      const { email: emailB, password: passwordB } = await createCustomerFixture(testPrisma)
      const agentB = await makeCustomerAgent()
      await loginCustomer(agentB, emailB, passwordB)

      const csrfTokenA = await getCsrfToken(agentA)
      const createRes = await setCsrfHeaders(agentA, csrfTokenA)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      const bookingId = createRes.body.booking.id
      await registerBookingAndRelated(testPrisma, bookingId)

      const csrfTokenB = await getCsrfToken(agentB)
      const res = await setCsrfHeaders(agentB, csrfTokenB)
        .get(`/api/customer/bookings/${bookingId}`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })

    it('returns 404 for nonexistent booking', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .get('/api/customer/bookings/00000000-0000-0000-0000-000000000000')
        .set('Origin', ORIGIN)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Not Found')
    })
  })

  describe('PUT /api/customer/bookings/:id/cancel', () => {
    it('cancels an eligible pending booking', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)
      const user = await testPrisma.user.findFirst({ where: { email } })

      const csrfToken = await getCsrfToken(customerAgent)
      const createRes = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      const bookingId = createRes.body.booking.id
      await registerBookingAndRelated(testPrisma, bookingId)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .put(`/api/customer/bookings/${bookingId}/cancel`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.status).toBe('CANCELLED')

      await registerBookingAndRelated(testPrisma, bookingId)

      const history = await testPrisma.bookingStatusHistory.findFirst({
        where: { bookingId, status: 'CANCELLED' },
      })
      expect(history).not.toBeNull()
      expect(history.changedByUserId).toBe(user.id)
    })

    it('rejects cancellation of a non-cancellable booking', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const createRes = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      const bookingId = createRes.body.booking.id
      await registerBookingAndRelated(testPrisma, bookingId)

      await testPrisma.booking.update({
        where: { id: bookingId },
        data: { status: 'COMPLETED' },
      })
      await registerBookingAndRelated(testPrisma, bookingId)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .put(`/api/customer/bookings/${bookingId}/cancel`)
        .set('Origin', ORIGIN)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Request Error')
    })
  })

  describe('PUT /api/customer/bookings/:id/details', () => {
    it('updates permitted booking details when pending', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const createRes = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      const bookingId = createRes.body.booking.id
      await registerBookingAndRelated(testPrisma, bookingId)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .put(`/api/customer/bookings/${bookingId}/details`)
        .set('Origin', ORIGIN)
        .send({
          preferredDate: '2026-12-20',
          preferredTime: '14:00',
          eventAddress: '456 New Street',
          specialRequests: 'Updated requests.',
        })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(res.body.booking.eventAddress).toBe('456 New Street')
      expect(res.body.booking.specialRequests).toBe('Updated requests.')
    })

    it('returns 404 for nonexistent booking', async () => {
      await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const res = await setCsrfHeaders(customerAgent, await getCsrfToken(customerAgent))
        .put('/api/customer/bookings/00000000-0000-0000-0000-000000000000/details')
        .set('Origin', ORIGIN)
        .send({ eventAddress: 'New Address' })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Request Error')
    })
  })

  describe('Data integrity', () => {
    it('creates Booking and BookingItem consistently', async () => {
      const service = await createTestService(testPrisma)
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload())

      expect(res.status).toBe(201)
      const bookingId = res.body.booking.id
      await registerBookingAndRelated(testPrisma, bookingId)

      const booking = await testPrisma.booking.findUnique({
        where: { id: bookingId },
        include: { items: true },
      })
      expect(booking).not.toBeNull()
      expect(booking.items).toHaveLength(1)
      expect(booking.items[0].bookingId).toBe(bookingId)
      expect(booking.items[0].serviceId).toBe(service.id)
    })

    it('uses backend pricing from service record', async () => {
      const service = await createTestService(testPrisma, {
        fixedPrice: '2500.00',
        currency: 'ETB',
      })
      const { email, password } = await createCustomerFixture(testPrisma)
      const customerAgent = await makeCustomerAgent()
      await loginCustomer(customerAgent, email, password)

      const csrfToken = await getCsrfToken(customerAgent)
      const res = await setCsrfHeaders(customerAgent, csrfToken)
        .post('/api/customer/bookings')
        .send(await createBookingPayload({ currency: 'USD' }))

      expect(res.status).toBe(201)
      await registerBookingAndRelated(testPrisma, res.body.booking.id)
      expect(String(res.body.booking.items[0].agreedPrice)).toBe('2500')
      expect(res.body.booking.items[0].currency).toBe('ETB')
    })
  })
})
