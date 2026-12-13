import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  createBooking,
  listCustomerBookings,
  getCustomerBooking,
  cancelCustomerBooking,
  updateCustomerBookingDetails,
  listAdminBookings,
  getAdminBooking,
  updateAdminBookingStatus,
  updateAdminBookingDetails,
} from './bookingApiService.js'
import { apiClient, ApiError } from './apiClient.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  apiClient.invalidateCsrfToken()
  vi.restoreAllMocks()
})

afterEach(() => {
  if (origFetch) globalThis.fetch = origFetch
  vi.restoreAllMocks()
})

function mockJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    async json() {
      return data
    },
    async text() {
      return JSON.stringify(data)
    },
  }
}

describe('createBooking', () => {
  it('POSTs to /api/customer/bookings with booking data', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING' },
    })

    const result = await createBooking({
      serviceName: 'Portrait Photography',
      preferredDate: '2026-12-15',
      preferredTime: '10:00',
      eventAddress: '123 Main St',
      eventLocation: 'Studio A',
      guestCount: 2,
      specialRequests: 'Natural light preferred',
    })

    expect(postSpy).toHaveBeenCalledWith('/api/customer/bookings', {
      serviceName: 'Portrait Photography',
      preferredDate: '2026-12-15',
      preferredTime: '10:00',
      eventAddress: '123 Main St',
      eventLocation: 'Studio A',
      guestCount: 2,
      specialRequests: 'Natural light preferred',
    })
    expect(result.ok).toBe(true)
    expect(result.booking.id).toBe('b1')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Validation failed', { status: 400, code: 'BAD_REQUEST' })
    vi.spyOn(apiClient, 'post').mockRejectedValue(error)

    await expect(createBooking({ serviceName: 'Test' })).rejects.toThrow(ApiError)
  })
})

describe('listCustomerBookings', () => {
  it('GETs from /api/customer/bookings', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      bookings: [
        { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING' },
        { id: 'b2', reference: 'SAMI-2026-002', status: 'CONFIRMED' },
      ],
    })

    const result = await listCustomerBookings()

    expect(getSpy).toHaveBeenCalledWith('/api/customer/bookings')
    expect(result.ok).toBe(true)
    expect(result.bookings).toHaveLength(2)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Unauthorized', { status: 401, code: 'UNAUTHORIZED' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(listCustomerBookings()).rejects.toThrow(ApiError)
  })
})

describe('getCustomerBooking', () => {
  it('GETs from /api/customer/bookings/:id', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING' },
    })

    const result = await getCustomerBooking('b1')

    expect(getSpy).toHaveBeenCalledWith('/api/customer/bookings/b1')
    expect(result.ok).toBe(true)
    expect(result.booking.id).toBe('b1')
  })

  it('throws ApiError on 404', async () => {
    const error = new ApiError('Booking not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getCustomerBooking('nonexistent')).rejects.toThrow(ApiError)
  })
})

describe('cancelCustomerBooking', () => {
  it('PUTs to /api/customer/bookings/:id/cancel', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'CANCELLED' },
    })

    const result = await cancelCustomerBooking('b1')

    expect(putSpy).toHaveBeenCalledWith('/api/customer/bookings/b1/cancel', {})
    expect(result.ok).toBe(true)
    expect(result.booking.status).toBe('CANCELLED')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Cannot cancel confirmed booking', { status: 400, code: 'BAD_REQUEST' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(cancelCustomerBooking('b1')).rejects.toThrow(ApiError)
  })
})

describe('updateCustomerBookingDetails', () => {
  it('PUTs to /api/customer/bookings/:id/details with data', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', preferredDate: '2026-12-20' },
    })

    const result = await updateCustomerBookingDetails('b1', {
      preferredDate: '2026-12-20',
      preferredTime: '14:00',
      eventAddress: '456 Oak Ave',
      eventLocation: 'Outdoor',
      specialRequests: 'Updated request',
    })

    expect(putSpy).toHaveBeenCalledWith('/api/customer/bookings/b1/details', {
      preferredDate: '2026-12-20',
      preferredTime: '14:00',
      eventAddress: '456 Oak Ave',
      eventLocation: 'Outdoor',
      specialRequests: 'Updated request',
    })
    expect(result.ok).toBe(true)
    expect(result.booking.preferredDate).toBe('2026-12-20')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Booking not pending', { status: 400, code: 'BAD_REQUEST' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updateCustomerBookingDetails('b1', { preferredDate: '2026-12-20' })).rejects.toThrow(ApiError)
  })
})

describe('listAdminBookings', () => {
  it('GETs from /api/admin/bookings', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      bookings: [
        { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', customer: { id: 'u1', email: 'cust@example.com' } },
        { id: 'b2', reference: 'SAMI-2026-002', status: 'CONFIRMED', customer: { id: 'u2', email: 'cust2@example.com' } },
      ],
    })

    const result = await listAdminBookings()

    expect(getSpy).toHaveBeenCalledWith('/api/admin/bookings')
    expect(result.ok).toBe(true)
    expect(result.bookings).toHaveLength(2)
    expect(result.bookings[0].customer).toBeDefined()
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Forbidden', { status: 403, code: 'FORBIDDEN' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(listAdminBookings()).rejects.toThrow(ApiError)
  })
})

describe('getAdminBooking', () => {
  it('GETs from /api/admin/bookings/:id', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', customer: { id: 'u1', email: 'cust@example.com' } },
    })

    const result = await getAdminBooking('b1')

    expect(getSpy).toHaveBeenCalledWith('/api/admin/bookings/b1')
    expect(result.ok).toBe(true)
    expect(result.booking.id).toBe('b1')
    expect(result.booking.customer).toBeDefined()
  })

  it('throws ApiError on 404', async () => {
    const error = new ApiError('Booking not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getAdminBooking('nonexistent')).rejects.toThrow(ApiError)
  })
})

describe('updateAdminBookingStatus', () => {
  it('PUTs to /api/admin/bookings/:id/status with status', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'CONFIRMED' },
    })

    const result = await updateAdminBookingStatus('b1', 'CONFIRMED')

    expect(putSpy).toHaveBeenCalledWith('/api/admin/bookings/b1/status', { status: 'CONFIRMED' })
    expect(result.ok).toBe(true)
    expect(result.booking.status).toBe('CONFIRMED')
  })

  it('throws ApiError on invalid transition', async () => {
    const error = new ApiError('Invalid status transition', { status: 400, code: 'BAD_REQUEST' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updateAdminBookingStatus('b1', 'INVALID')).rejects.toThrow(ApiError)
  })
})

describe('updateAdminBookingDetails', () => {
  it('PUTs to /api/admin/bookings/:id/details with data', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'CONFIRMED', guestCount: 10 },
    })

    const result = await updateAdminBookingDetails('b1', {
      preferredDate: '2026-12-25',
      preferredTime: '18:00',
      eventAddress: '789 Elm St',
      eventLocation: 'Banquet Hall',
      guestCount: 10,
      specialRequests: 'VIP setup',
    })

    expect(putSpy).toHaveBeenCalledWith('/api/admin/bookings/b1/details', {
      preferredDate: '2026-12-25',
      preferredTime: '18:00',
      eventAddress: '789 Elm St',
      eventLocation: 'Banquet Hall',
      guestCount: 10,
      specialRequests: 'VIP setup',
    })
    expect(result.ok).toBe(true)
    expect(result.booking.guestCount).toBe(10)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Booking not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updateAdminBookingDetails('b1', { guestCount: 5 })).rejects.toThrow(ApiError)
  })
})
