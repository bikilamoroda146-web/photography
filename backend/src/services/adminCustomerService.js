import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 25
const MAX_LIMIT = 100
const RECENT_BOOKINGS_LIMIT = 5

const ORDER_BY_SQL = {
  name: Prisma.sql`ORDER BY LOWER(COALESCE(cp.name, u.email)) ASC, u.id ASC`,
  recent: Prisma.sql`ORDER BY MAX(b."submittedAt") DESC NULLS LAST, u.id ASC`,
  bookings: Prisma.sql`ORDER BY COUNT(b.id) DESC, MAX(b."submittedAt") DESC NULLS LAST, u.id ASC`,
}

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`)
}

function normalizeParams({ search, sort, page, limit }) {
  const normalizedPage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : DEFAULT_PAGE
  const normalizedLimit = Number.isFinite(limit)
    ? Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limit)))
    : DEFAULT_LIMIT
  const normalizedSearch = typeof search === 'string' ? search.trim() : ''
  const normalizedSort = Object.hasOwn(ORDER_BY_SQL, sort) ? sort : 'name'

  return { search: normalizedSearch, sort: normalizedSort, page: normalizedPage, limit: normalizedLimit }
}

export async function listAdminCustomers(params = {}) {
  const { search, sort, page, limit } = normalizeParams(params)
  const offset = (page - 1) * limit

  const searchCondition = search
    ? (() => {
        const pattern = `%${escapeLikePattern(search)}%`
        return Prisma.sql`AND (u.email ILIKE ${pattern} ESCAPE '\\' OR cp.name ILIKE ${pattern} ESCAPE '\\' OR cp.phone ILIKE ${pattern} ESCAPE '\\')`
      })()
    : Prisma.empty

  const countRows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS total
    FROM "User" u
    LEFT JOIN "CustomerProfile" cp ON cp."userId" = u.id
    WHERE u.role = 'CUSTOMER' ${searchCondition}
  `
  const total = Number(countRows[0]?.total ?? 0)

  const rows = await prisma.$queryRaw`
    SELECT
      u.id AS id,
      u.email AS email,
      cp.name AS name,
      cp.phone AS phone,
      COUNT(b.id)::int AS "bookingCount",
      MAX(b."submittedAt") AS "mostRecentBookingAt"
    FROM "User" u
    LEFT JOIN "CustomerProfile" cp ON cp."userId" = u.id
    LEFT JOIN "Booking" b ON b."customerUserId" = u.id
    WHERE u.role = 'CUSTOMER' ${searchCondition}
    GROUP BY u.id, u.email, cp.name, cp.phone
    ${ORDER_BY_SQL[sort]}
    LIMIT ${limit} OFFSET ${offset}
  `

  const recentBookingsByUser = new Map()
  const customerIds = rows.map((row) => row.id)

  if (customerIds.length > 0) {
    const recentRows = await prisma.$queryRaw`
      SELECT "userId", id, reference, "serviceName", "preferredDate", "submittedAt", status
      FROM (
        SELECT
          b."customerUserId" AS "userId",
          b.id AS id,
          b.reference AS reference,
          (
            SELECT bi."serviceName"
            FROM "BookingItem" bi
            WHERE bi."bookingId" = b.id
            ORDER BY bi.id ASC
            LIMIT 1
          ) AS "serviceName",
          b."preferredDate" AS "preferredDate",
          b."submittedAt" AS "submittedAt",
          b.status AS status,
          ROW_NUMBER() OVER (
            PARTITION BY b."customerUserId"
            ORDER BY b."submittedAt" DESC, b.id DESC
          ) AS "rowNumber"
        FROM "Booking" b
        WHERE b."customerUserId" IN (${Prisma.join(customerIds)})
      ) ranked
      WHERE "rowNumber" <= ${RECENT_BOOKINGS_LIMIT}
      ORDER BY "userId" ASC, "submittedAt" DESC, id DESC
    `

    for (const row of recentRows) {
      const booking = {
        id: row.id,
        reference: row.reference,
        serviceName: row.serviceName,
        preferredDate: row.preferredDate,
        submittedAt: row.submittedAt,
        status: row.status,
      }
      const existing = recentBookingsByUser.get(row.userId) || []
      existing.push(booking)
      recentBookingsByUser.set(row.userId, existing)
    }
  }

  const customers = rows.map((row) => ({
    id: row.id,
    name: row.name ?? null,
    email: row.email,
    phone: row.phone ?? '',
    bookingCount: Number(row.bookingCount),
    mostRecentBookingAt: row.mostRecentBookingAt ?? null,
    recentBookings: recentBookingsByUser.get(row.id) || [],
  }))

  return { customers, page, limit, total }
}
