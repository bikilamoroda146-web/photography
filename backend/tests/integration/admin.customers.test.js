import { describe, it, expect } from 'vitest'
import { testRegistry } from '../helpers/test-registry.js'
import { getTestPrisma } from '../helpers/test-prisma.js'
import {
  makeAgent,
  getCsrfToken,
  setCsrfHeaders,
  createVerifiedCustomer,
  createAdminFixture,
} from '../helpers/auth-test-helpers.js'
import { hashPassword } from '../../src/utils/password.js'

const ORIGIN = 'http://localhost:5173'

let counter = 0
function uniq(label) {
  counter += 1
  return `${label}-${Date.now()}-${counter}`
}

async function createCustomerFixture({ name, phone = '', bookings = [] }) {
  const testPrisma = getTestPrisma()
  const email = `${uniq('admin.customers')}@example.com`
  const user = await testPrisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('ValidPassword123'),
      role: 'CUSTOMER',
      emailVerifiedAt: new Date(),
    },
  })
  testRegistry.register('user', user.id)

  const profile = await testPrisma.customerProfile.create({
    data: { userId: user.id, name, phone },
  })
  testRegistry.register('customerProfile', profile.id)

  for (const bookingData of bookings) {
    const booking = await testPrisma.booking.create({
      data: {
        reference: uniq('TEST'),
        customerUserId: user.id,
        preferredDate: new Date('2026-12-15'),
        preferredTime: '10:00',
        eventAddress: '123 Main Street',
        eventLocation: 'Studio A',
        status: bookingData.status || 'PENDING',
        submittedAt: new Date(bookingData.submittedAt),
        items: {
          create: {
            serviceName: bookingData.serviceName || 'Wedding Photography',
            serviceDescription: 'Full day wedding coverage',
            agreedPrice: '1500.00',
            currency: 'ETB',
          },
        },
      },
      include: { items: true },
    })
    testRegistry.register('booking', booking.id)
    for (const item of booking.items) {
      testRegistry.register('bookingItem', item.id)
    }
  }

  return { user, profile, email }
}

async function loginAsAdmin() {
  const admin = await createAdminFixture()
  const agent = await makeAgent()
  const csrfToken = await getCsrfToken(agent)
  const res = await setCsrfHeaders(agent, csrfToken)
    .post('/api/auth/login')
    .send({ email: admin.email, password: admin.password })
  expect(res.status).toBe(200)
  return { admin, agent }
}

describe('GET /api/admin/customers', () => {
  it('returns 401 when unauthenticated', async () => {
    const agent = await makeAgent()

    const res = await agent.get('/api/admin/customers').set('Origin', ORIGIN)

    expect(res.status).toBe(401)
  })

  it('returns 403 for a CUSTOMER request', async () => {
    const agent = await makeAgent()
    await createVerifiedCustomer(agent, {
      email: `${uniq('admin.customers.customer')}@example.com`,
      password: 'ValidPassword123',
      name: 'Regular Customer',
    })

    const res = await agent.get('/api/admin/customers').set('Origin', ORIGIN)

    expect(res.status).toBe(403)
  })

  it('returns 200 for ADMIN with aggregates and excludes ADMIN accounts', async () => {
    const { admin, agent } = await loginAsAdmin()
    const alice = await createCustomerFixture({
      name: 'Alice Anders',
      phone: '555-0101',
      bookings: [
        { submittedAt: '2026-11-01T10:00:00.000Z', serviceName: 'Portrait Session' },
        { submittedAt: '2026-11-20T10:00:00.000Z', serviceName: 'Wedding Photography' },
        { submittedAt: '2026-11-10T10:00:00.000Z', serviceName: 'Portrait Session' },
      ],
    })
    await createCustomerFixture({ name: 'Bob Builder', phone: '555-0202' })

    const res = await agent.get('/api/admin/customers').set('Origin', ORIGIN)

    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.page).toBe(1)
    expect(res.body.limit).toBe(25)
    expect(Array.isArray(res.body.customers)).toBe(true)

    const found = res.body.customers.find((c) => c.email === alice.email)
    expect(found).toBeDefined()
    expect(found.id).toBe(alice.user.id)
    expect(found.name).toBe('Alice Anders')
    expect(found.phone).toBe('555-0101')
    expect(found.bookingCount).toBe(3)
    expect(found.mostRecentBookingAt).toBe('2026-11-20T10:00:00.000Z')
    expect(found.recentBookings).toHaveLength(3)
    expect(found.recentBookings[0].submittedAt).toBe('2026-11-20T10:00:00.000Z')
    expect(found.recentBookings[0].serviceName).toBe('Wedding Photography')
    expect(Object.keys(found.recentBookings[0]).sort()).toEqual(
      ['id', 'reference', 'serviceName', 'preferredDate', 'submittedAt', 'status'].sort(),
    )

    expect(res.body.customers.some((c) => c.email === admin.email)).toBe(false)
    expect(JSON.stringify(res.body)).not.toContain('passwordHash')
  })

  it('searches by name, email, and phone', async () => {
    const { agent } = await loginAsAdmin()
    const carol = await createCustomerFixture({ name: 'Carol Carter', phone: '555-0303' })
    await createCustomerFixture({ name: 'Dave Dawson', phone: '555-0404' })

    const byName = await agent.get('/api/admin/customers?search=carol').set('Origin', ORIGIN)
    expect(byName.status).toBe(200)
    expect(byName.body.customers.map((c) => c.email)).toContain(carol.email)
    expect(byName.body.customers.some((c) => c.name === 'Dave Dawson')).toBe(false)

    const byPhone = await agent.get('/api/admin/customers?search=0303').set('Origin', ORIGIN)
    expect(byPhone.body.customers.map((c) => c.email)).toEqual([carol.email])

    const byEmail = await agent.get(`/api/admin/customers?search=${encodeURIComponent(carol.email)}`).set('Origin', ORIGIN)
    expect(byEmail.body.customers.map((c) => c.email)).toEqual([carol.email])
  })

  it('sorts by bookings and recent, and paginates', async () => {
    const { agent } = await loginAsAdmin()
    const busy = await createCustomerFixture({
      name: 'Busy Bee',
      bookings: [
        { submittedAt: '2026-10-01T10:00:00.000Z' },
        { submittedAt: '2026-12-01T10:00:00.000Z' },
      ],
    })
    const quiet = await createCustomerFixture({
      name: 'Quiet Quinn',
      bookings: [{ submittedAt: '2026-11-15T10:00:00.000Z' }],
    })

    const byBookings = await agent.get('/api/admin/customers?sort=bookings').set('Origin', ORIGIN)
    const busyIdx = byBookings.body.customers.findIndex((c) => c.email === busy.email)
    const quietIdx = byBookings.body.customers.findIndex((c) => c.email === quiet.email)
    expect(busyIdx).toBeGreaterThanOrEqual(0)
    expect(quietIdx).toBeGreaterThan(busyIdx)

    const byRecent = await agent.get('/api/admin/customers?sort=recent').set('Origin', ORIGIN)
    const busyRecentIdx = byRecent.body.customers.findIndex((c) => c.email === busy.email)
    const quietRecentIdx = byRecent.body.customers.findIndex((c) => c.email === quiet.email)
    expect(busyRecentIdx).toBeLessThan(quietRecentIdx)

    const page1 = await agent.get('/api/admin/customers?limit=1&page=1').set('Origin', ORIGIN)
    const page2 = await agent.get('/api/admin/customers?limit=1&page=2').set('Origin', ORIGIN)
    expect(page1.body.customers).toHaveLength(1)
    expect(page2.body.customers).toHaveLength(1)
    expect(page1.body.total).toBeGreaterThanOrEqual(2)
    expect(page2.body.total).toBe(page1.body.total)
    expect(page1.body.customers[0].id).not.toBe(page2.body.customers[0].id)
  })

  it('rejects invalid query parameters with 400', async () => {
    const { agent } = await loginAsAdmin()

    const res = await agent.get('/api/admin/customers?sort=bogus').set('Origin', ORIGIN)

    expect(res.status).toBe(400)
  })

  it('enforces the maximum page number', async () => {
    const { agent } = await loginAsAdmin()

    const beyond = await agent.get('/api/admin/customers?page=1000001').set('Origin', ORIGIN)
    expect(beyond.status).toBe(400)

    const atMax = await agent.get('/api/admin/customers?page=1000000').set('Origin', ORIGIN)
    expect(atMax.status).toBe(200)
    expect(atMax.body.customers).toEqual([])
  })
})
