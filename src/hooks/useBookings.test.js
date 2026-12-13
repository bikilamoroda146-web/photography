import { renderHook, act, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import useBookings from './useBookings.js'
import * as bookingApiService from '../services/bookingApiService.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(bookingApiService, 'listCustomerBookings')
  vi.spyOn(bookingApiService, 'createBooking')
  vi.spyOn(bookingApiService, 'cancelCustomerBooking')
  vi.spyOn(bookingApiService, 'updateCustomerBookingDetails')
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
    async json() { return data },
    async text() { return JSON.stringify(data) },
  }
}

describe('useBookings', () => {
  it('fetches bookings on mount with email', async () => {
    bookingApiService.listCustomerBookings.mockResolvedValue({
      ok: true,
      bookings: [
        { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', service: 'Portrait' },
        { id: 'b2', reference: 'SAMI-2026-002', status: 'CONFIRMED', service: 'Video' },
      ],
    })

    const { result } = renderHook(() => useBookings('sami@example.com'))

    expect(result.current.loading).toBe(true)
    expect(result.current.bookings).toEqual([])

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.bookings).toHaveLength(2)
    expect(result.current.bookings[0].id).toBe('b1')
    expect(result.current.error).toBe('')
    expect(bookingApiService.listCustomerBookings).toHaveBeenCalledTimes(1)
  })

  it('returns empty bookings when no email provided', async () => {
    const { result } = renderHook(() => useBookings(null))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.bookings).toEqual([])
    expect(result.current.error).toBe('')
    expect(bookingApiService.listCustomerBookings).not.toHaveBeenCalled()
  })

  it('sets error on fetch failure', async () => {
    bookingApiService.listCustomerBookings.mockRejectedValue(
      new Error('Network error')
    )

    const { result } = renderHook(() => useBookings('sami@example.com'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.bookings).toEqual([])
  })

  it('createBooking adds new booking to list', async () => {
    bookingApiService.listCustomerBookings.mockResolvedValue({
      ok: true,
      bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', service: 'Portrait' }],
    })
    bookingApiService.createBooking.mockResolvedValue({
      ok: true,
      booking: { id: 'b2', reference: 'SAMI-2026-002', status: 'PENDING', service: 'Video' },
    })

    const { result } = renderHook(() => useBookings('sami@example.com'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    const newBooking = await act(async () => {
      return result.current.createBooking({
        serviceName: 'Video',
        preferredDate: '2026-12-20',
      })
    })

    expect(newBooking.id).toBe('b2')
    expect(result.current.bookings).toHaveLength(2)
    expect(result.current.bookings[0].id).toBe('b2')
    expect(bookingApiService.createBooking).toHaveBeenCalledWith({
      serviceName: 'Video',
      preferredDate: '2026-12-20',
    })
  })

  it('createBooking throws on API error', async () => {
    bookingApiService.listCustomerBookings.mockResolvedValue({
      ok: true,
      bookings: [],
    })
    const apiError = new Error('Validation failed')
    apiError.status = 400
    bookingApiService.createBooking.mockRejectedValue(apiError)

    const { result } = renderHook(() => useBookings('sami@example.com'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    await expect(act(async () => {
      await result.current.createBooking({ serviceName: 'Video' })
    })).rejects.toThrow('Validation failed')
  })

  it('cancelBooking updates booking in list', async () => {
    bookingApiService.listCustomerBookings.mockResolvedValue({
      ok: true,
      bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', service: 'Portrait' }],
    })
    bookingApiService.cancelCustomerBooking.mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'CANCELLED', service: 'Portrait' },
    })

    const { result } = renderHook(() => useBookings('sami@example.com'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.cancelBooking('b1')
    })

    expect(result.current.bookings[0].status).toBe('CANCELLED')
    expect(bookingApiService.cancelCustomerBooking).toHaveBeenCalledWith('b1')
  })

  it('updateBookingDetails updates booking in list', async () => {
    bookingApiService.listCustomerBookings.mockResolvedValue({
      ok: true,
      bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', preferredDate: '2026-12-15', service: 'Portrait' }],
    })
    bookingApiService.updateCustomerBookingDetails.mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', preferredDate: '2026-12-20', service: 'Portrait' },
    })

    const { result } = renderHook(() => useBookings('sami@example.com'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.updateBookingDetails('b1', { preferredDate: '2026-12-20' })
    })

    expect(result.current.bookings[0].preferredDate).toBe('2026-12-20')
    expect(bookingApiService.updateCustomerBookingDetails).toHaveBeenCalledWith('b1', { preferredDate: '2026-12-20' })
  })

  it('refetch reloads bookings', async () => {
    bookingApiService.listCustomerBookings
      .mockResolvedValueOnce({ ok: true, bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING' }] })
      .mockResolvedValueOnce({ ok: true, bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'CONFIRMED' }] })

    const { result } = renderHook(() => useBookings('sami@example.com'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.bookings[0].status).toBe('PENDING')

    await act(async () => {
      await result.current.refetch()
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.bookings[0].status).toBe('CONFIRMED')
    expect(bookingApiService.listCustomerBookings).toHaveBeenCalledTimes(2)
  })
})
