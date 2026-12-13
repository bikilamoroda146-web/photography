import { renderHook, act, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useAdminBookings } from './useAdminBookings.js'
import * as bookingApiService from '../services/bookingApiService.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(bookingApiService, 'listAdminBookings')
  vi.spyOn(bookingApiService, 'getAdminBooking')
  vi.spyOn(bookingApiService, 'updateAdminBookingStatus')
  vi.spyOn(bookingApiService, 'updateAdminBookingDetails')
})

afterEach(() => {
  if (origFetch) globalThis.fetch = origFetch
  vi.restoreAllMocks()
})

describe('useAdminBookings', () => {
  it('fetches bookings on mount', async () => {
    bookingApiService.listAdminBookings.mockResolvedValue({
      ok: true,
      bookings: [
        { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', service: 'Portrait', customer: { id: 'u1', email: 'cust@example.com' } },
        { id: 'b2', reference: 'SAMI-2026-002', status: 'CONFIRMED', service: 'Video', customer: { id: 'u2', email: 'cust2@example.com' } },
      ],
    })

    const { result } = renderHook(() => useAdminBookings())

    expect(result.current.loading).toBe(true)
    expect(result.current.bookings).toEqual([])

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.bookings).toHaveLength(2)
    expect(result.current.bookings[0].id).toBe('b1')
    expect(result.current.error).toBe('')
    expect(bookingApiService.listAdminBookings).toHaveBeenCalledTimes(1)
  })

  it('sets error on fetch failure', async () => {
    bookingApiService.listAdminBookings.mockRejectedValue(
      new Error('Network error')
    )

    const { result } = renderHook(() => useAdminBookings())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.bookings).toEqual([])
  })

  it('updateStatus updates booking in list', async () => {
    bookingApiService.listAdminBookings.mockResolvedValue({
      ok: true,
      bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', service: 'Portrait' }],
    })
    bookingApiService.updateAdminBookingStatus.mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'CONFIRMED', service: 'Portrait' },
    })

    const { result } = renderHook(() => useAdminBookings())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.updateStatus('b1', 'CONFIRMED')
    })

    expect(result.current.bookings[0].status).toBe('CONFIRMED')
    expect(bookingApiService.updateAdminBookingStatus).toHaveBeenCalledWith('b1', 'CONFIRMED')
  })

  it('updateDetails updates booking in list', async () => {
    bookingApiService.listAdminBookings.mockResolvedValue({
      ok: true,
      bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', preferredDate: '2026-12-15', service: 'Portrait' }],
    })
    bookingApiService.updateAdminBookingDetails.mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', preferredDate: '2026-12-20', service: 'Portrait' },
    })

    const { result } = renderHook(() => useAdminBookings())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.updateDetails('b1', { preferredDate: '2026-12-20' })
    })

    expect(result.current.bookings[0].preferredDate).toBe('2026-12-20')
    expect(bookingApiService.updateAdminBookingDetails).toHaveBeenCalledWith('b1', { preferredDate: '2026-12-20' })
  })

  it('getBooking fetches single booking', async () => {
    bookingApiService.listAdminBookings.mockResolvedValue({
      ok: true,
      bookings: [],
    })
    bookingApiService.getAdminBooking.mockResolvedValue({
      ok: true,
      booking: { id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING', service: 'Portrait' },
    })

    const { result } = renderHook(() => useAdminBookings())

    await waitFor(() => expect(result.current.loading).toBe(false))

    const booking = await act(async () => {
      return result.current.getBooking('b1')
    })

    expect(booking.id).toBe('b1')
    expect(bookingApiService.getAdminBooking).toHaveBeenCalledWith('b1')
  })

  it('refetch reloads bookings', async () => {
    bookingApiService.listAdminBookings
      .mockResolvedValueOnce({ ok: true, bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'PENDING' }] })
      .mockResolvedValueOnce({ ok: true, bookings: [{ id: 'b1', reference: 'SAMI-2026-001', status: 'CONFIRMED' }] })

    const { result } = renderHook(() => useAdminBookings())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.bookings[0].status).toBe('PENDING')

    await act(async () => {
      await result.current.refetch()
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.bookings[0].status).toBe('CONFIRMED')
    expect(bookingApiService.listAdminBookings).toHaveBeenCalledTimes(2)
  })
})