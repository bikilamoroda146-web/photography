import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/lib/prisma.js', () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}))

import { prisma as mockedPrisma } from '../../../src/lib/prisma.js'
import { listAdminCustomers } from '../../../src/services/adminCustomerService.js'

function sqlText(call) {
  return call
    .map((arg) => {
      if (Array.isArray(arg)) return arg.join(' ')
      if (arg && typeof arg === 'object' && 'text' in arg) return arg.text
      return String(arg)
    })
    .join(' ')
}

const aliceRow = {
  id: 'user-1',
  email: 'alice@example.com',
  name: 'Alice Anders',
  phone: '555-0101',
  bookingCount: 3,
  mostRecentBookingAt: new Date('2026-11-20T10:00:00.000Z'),
}

const bobRow = {
  id: 'user-2',
  email: 'bob@example.com',
  name: null,
  phone: '',
  bookingCount: 0,
  mostRecentBookingAt: null,
}

const aliceRecent = [
  {
    userId: 'user-1',
    id: 'booking-3',
    reference: 'SAMI-003',
    serviceName: 'Wedding Photography',
    preferredDate: new Date('2026-12-15T00:00:00.000Z'),
    submittedAt: new Date('2026-11-20T10:00:00.000Z'),
    status: 'PENDING',
  },
  {
    userId: 'user-1',
    id: 'booking-2',
    reference: 'SAMI-002',
    serviceName: 'Portrait Session',
    preferredDate: new Date('2026-12-01T00:00:00.000Z'),
    submittedAt: new Date('2026-11-10T10:00:00.000Z'),
    status: 'CONFIRMED',
  },
]

function mockQueries({ total = 2, rows = [aliceRow, bobRow], recent = aliceRecent } = {}) {
  mockedPrisma.$queryRaw.mockImplementation(async (strings, ...values) => {
    const sql = sqlText([strings, ...values])
    if (sql.includes('ROW_NUMBER()')) return recent
    if (sql.includes('AS total')) return [{ total }]
    return rows
  })
}

function allSql() {
  return mockedPrisma.$queryRaw.mock.calls.map((call) => sqlText(call)).join('\n')
}

function collectValuesFromArg(arg, out) {
  if (Array.isArray(arg)) {
    for (const item of arg) collectValuesFromArg(item, out)
  } else if (arg && typeof arg === 'object' && Array.isArray(arg.values)) {
    for (const item of arg.values) collectValuesFromArg(item, out)
  } else {
    out.push(arg)
  }
}

function allParamValues() {
  const out = []
  for (const call of mockedPrisma.$queryRaw.mock.calls) {
    for (const arg of call.slice(1)) collectValuesFromArg(arg, out)
  }
  return out
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('listAdminCustomers', () => {
  it('returns mapped customers with aggregates and recent bookings', async () => {
    mockQueries()

    const result = await listAdminCustomers({})

    expect(result.total).toBe(2)
    expect(result.page).toBe(1)
    expect(result.limit).toBe(25)
    expect(result.customers).toHaveLength(2)

    const alice = result.customers[0]
    expect(alice).toEqual({
      id: 'user-1',
      name: 'Alice Anders',
      email: 'alice@example.com',
      phone: '555-0101',
      bookingCount: 3,
      mostRecentBookingAt: new Date('2026-11-20T10:00:00.000Z'),
      recentBookings: [
        {
          id: 'booking-3',
          reference: 'SAMI-003',
          serviceName: 'Wedding Photography',
          preferredDate: new Date('2026-12-15T00:00:00.000Z'),
          submittedAt: new Date('2026-11-20T10:00:00.000Z'),
          status: 'PENDING',
        },
        {
          id: 'booking-2',
          reference: 'SAMI-002',
          serviceName: 'Portrait Session',
          preferredDate: new Date('2026-12-01T00:00:00.000Z'),
          submittedAt: new Date('2026-11-10T10:00:00.000Z'),
          status: 'CONFIRMED',
        },
      ],
    })

    expect(Object.keys(alice.recentBookings[0]).sort()).toEqual(
      ['id', 'reference', 'serviceName', 'preferredDate', 'submittedAt', 'status'].sort(),
    )
    expect(result.customers[1].recentBookings).toEqual([])
    expect(result.customers[1].mostRecentBookingAt).toBeNull()
  })

  it('filters to CUSTOMER accounts only', async () => {
    mockQueries()

    await listAdminCustomers({})

    const sql = allSql()
    expect(sql).toContain("u.role = 'CUSTOMER'")
    expect(sql).not.toContain('ADMIN')
  })

  it('searches name, email, and phone with escaped LIKE pattern', async () => {
    mockQueries({ rows: [aliceRow], total: 1 })

    const result = await listAdminCustomers({ search: 'alice_%' })

    expect(result.customers).toHaveLength(1)
    const sql = allSql()
    expect(sql).toContain('u.email ILIKE')
    expect(sql).toContain('cp.name ILIKE')
    expect(sql).toContain('cp.phone ILIKE')
    expect(sql.match(/ESCAPE '\\'/g)).toHaveLength(6)
    expect(allParamValues()).toContain('%alice\\_\\%%')
  })

  it('sorts by name by default', async () => {
    mockQueries()

    await listAdminCustomers({})

    expect(allSql()).toContain('LOWER(COALESCE(cp.name, u.email)) ASC')
  })

  it('falls back to name sorting for inherited object keys', async () => {
    mockQueries()

    await listAdminCustomers({ sort: 'constructor' })
    expect(allSql()).toContain('LOWER(COALESCE(cp.name, u.email)) ASC')

    await listAdminCustomers({ sort: 'toString' })
    expect(allSql()).toContain('LOWER(COALESCE(cp.name, u.email)) ASC')
  })

  it('sorts by most recent booking when sort=recent', async () => {
    mockQueries()

    await listAdminCustomers({ sort: 'recent' })

    expect(allSql()).toContain('MAX(b."submittedAt") DESC NULLS LAST')
  })

  it('sorts by booking count when sort=bookings', async () => {
    mockQueries()

    await listAdminCustomers({ sort: 'bookings' })

    expect(allSql()).toContain('COUNT(b.id) DESC')
  })

  it('paginates with limit and offset and reports total', async () => {
    mockQueries({ total: 42, rows: [aliceRow] })

    const result = await listAdminCustomers({ page: 3, limit: 10 })

    expect(result.page).toBe(3)
    expect(result.limit).toBe(10)
    expect(result.total).toBe(42)
    const allValues = allParamValues()
    expect(allValues).toContain(10)
    expect(allValues).toContain(20)
  })

  it('clamps limit to a maximum of 100', async () => {
    mockQueries({ rows: [aliceRow] })

    const result = await listAdminCustomers({ limit: 500 })

    expect(result.limit).toBe(100)
  })

  it('never selects sensitive fields', async () => {
    mockQueries()

    const result = await listAdminCustomers({})

    const sql = allSql()
    expect(sql).not.toContain('passwordHash')
    expect(sql).not.toContain('tokenHash')
    expect(sql).not.toContain('CustomerSettings')
    expect(sql).not.toContain('verificationToken')
    expect(JSON.stringify(result)).not.toContain('passwordHash')
  })

  it('skips the recent-bookings query for an empty page', async () => {
    mockQueries({ total: 0, rows: [] })

    const result = await listAdminCustomers({ page: 9 })

    expect(result.customers).toEqual([])
    expect(result.total).toBe(0)
    expect(mockedPrisma.$queryRaw).toHaveBeenCalledTimes(2)
  })
})
