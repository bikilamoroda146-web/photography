import { renderHook, act, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useAdminCustomers } from './useAdminCustomers.js'
import * as adminCustomerService from '../services/adminCustomerService.js'

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(adminCustomerService, 'listAdminCustomers')
})

afterEach(() => {
  vi.restoreAllMocks()
})

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const aliceResponse = {
  ok: true,
  customers: [{ id: 'u1', name: 'Alice Anders', email: 'alice@example.com', phone: '', bookingCount: 1, mostRecentBookingAt: null, recentBookings: [] }],
  page: 1,
  limit: 25,
  total: 99,
}

const bobResponse = {
  ok: true,
  customers: [{ id: 'u2', name: null, email: 'bob@example.com', phone: '', bookingCount: 0, mostRecentBookingAt: null, recentBookings: [] }],
  page: 1,
  limit: 25,
  total: 1,
}

describe('useAdminCustomers', () => {
  it('fetches customers with default parameters on mount', async () => {
    adminCustomerService.listAdminCustomers.mockResolvedValue({
      ok: true,
      customers: [
        { id: 'u1', name: 'Alice Anders', email: 'alice@example.com', phone: '555-0101', bookingCount: 2, mostRecentBookingAt: '2026-12-01T10:00:00.000Z', recentBookings: [] },
        { id: 'u2', name: null, email: 'bob@example.com', phone: '', bookingCount: 0, mostRecentBookingAt: null, recentBookings: [] },
      ],
      page: 1,
      limit: 25,
      total: 2,
    })

    const { result } = renderHook(() => useAdminCustomers())

    expect(result.current.loading).toBe(true)
    expect(result.current.customers).toEqual([])
    expect(result.current.total).toBe(0)

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(adminCustomerService.listAdminCustomers).toHaveBeenCalledWith({ search: '', sort: 'name', page: 1, limit: 25 })
    expect(result.current.customers).toHaveLength(2)
    expect(result.current.customers[0].id).toBe('u1')
    expect(result.current.total).toBe(2)
    expect(result.current.page).toBe(1)
    expect(result.current.limit).toBe(25)
    expect(result.current.error).toBe('')
  })

  it('passes search, sort, page, and limit through to the service', async () => {
    adminCustomerService.listAdminCustomers.mockResolvedValue({
      ok: true,
      customers: [],
      page: 2,
      limit: 10,
      total: 21,
    })

    const { result } = renderHook(() => useAdminCustomers({ search: 'alice', sort: 'recent', page: 2, limit: 10 }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(adminCustomerService.listAdminCustomers).toHaveBeenCalledWith({ search: 'alice', sort: 'recent', page: 2, limit: 10 })
    expect(result.current.page).toBe(2)
    expect(result.current.limit).toBe(10)
    expect(result.current.total).toBe(21)
  })

  it('refetches when parameters change', async () => {
    adminCustomerService.listAdminCustomers
      .mockResolvedValueOnce({ ok: true, customers: [{ id: 'u1', email: 'alice@example.com' }], page: 1, limit: 25, total: 1 })
      .mockResolvedValueOnce({ ok: true, customers: [{ id: 'u2', email: 'bob@example.com' }], page: 1, limit: 25, total: 1 })

    const { result, rerender } = renderHook(
      ({ search }) => useAdminCustomers({ search }),
      { initialProps: { search: '' } },
    )

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.customers[0].id).toBe('u1')

    rerender({ search: 'bob' })

    await waitFor(() => expect(result.current.customers[0]?.id).toBe('u2'))
    expect(adminCustomerService.listAdminCustomers).toHaveBeenLastCalledWith({ search: 'bob', sort: 'name', page: 1, limit: 25 })
    expect(adminCustomerService.listAdminCustomers).toHaveBeenCalledTimes(2)
  })

  it('sets error and clears customers on fetch failure', async () => {
    adminCustomerService.listAdminCustomers.mockRejectedValue(new Error('Network error'))

    const { result } = renderHook(() => useAdminCustomers())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.customers).toEqual([])
    expect(result.current.total).toBe(0)
  })

  it('refetch reloads customers', async () => {
    adminCustomerService.listAdminCustomers
      .mockResolvedValueOnce({ ok: true, customers: [], page: 1, limit: 25, total: 0 })
      .mockResolvedValueOnce({ ok: true, customers: [{ id: 'u9', email: 'new@example.com' }], page: 1, limit: 25, total: 1 })

    const { result } = renderHook(() => useAdminCustomers())

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.total).toBe(0)

    await act(async () => {
      await result.current.refetch()
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.customers).toHaveLength(1)
    expect(result.current.total).toBe(1)
    expect(adminCustomerService.listAdminCustomers).toHaveBeenCalledTimes(2)
  })

  it('ignores an older request that resolves after a newer request', async () => {
    const requestA = deferred()
    const requestB = deferred()
    adminCustomerService.listAdminCustomers
      .mockReturnValueOnce(requestA.promise)
      .mockReturnValueOnce(requestB.promise)

    const { result, rerender } = renderHook(
      ({ search }) => useAdminCustomers({ search }),
      { initialProps: { search: 'alice' } },
    )

    // Request A (alice) is in flight; start request B (bob) before A resolves.
    rerender({ search: 'bob' })
    expect(result.current.loading).toBe(true)

    // Resolve the newer request B first.
    await act(async () => {
      requestB.resolve(bobResponse)
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.customers[0].id).toBe('u2')
    expect(result.current.total).toBe(1)

    // The older request A now resolves with a different result set.
    await act(async () => {
      requestA.resolve(aliceResponse)
    })

    // Bob's newer results must remain; A must not overwrite any state.
    expect(result.current.customers[0].id).toBe('u2')
    expect(result.current.total).toBe(1)
    expect(result.current.page).toBe(1)
    expect(result.current.limit).toBe(25)
    expect(result.current.error).toBe('')
    expect(result.current.loading).toBe(false)
  })

  it('does not let an older request clear loading while the latest request is still running', async () => {
    const requestA = deferred()
    const requestB = deferred()
    adminCustomerService.listAdminCustomers
      .mockReturnValueOnce(requestA.promise)
      .mockReturnValueOnce(requestB.promise)

    const { result, rerender } = renderHook(
      ({ search }) => useAdminCustomers({ search }),
      { initialProps: { search: 'alice' } },
    )

    rerender({ search: 'bob' })

    // The older request A resolves first, while B is still in flight.
    await act(async () => {
      requestA.resolve(aliceResponse)
    })

    expect(result.current.loading).toBe(true)
    expect(result.current.customers).toEqual([])
    expect(result.current.total).toBe(0)

    await act(async () => {
      requestB.resolve(bobResponse)
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.customers[0].id).toBe('u2')
    expect(result.current.total).toBe(1)
  })

  it('ignores an older request failure after a newer request succeeds', async () => {
    const requestA = deferred()
    const requestB = deferred()
    adminCustomerService.listAdminCustomers
      .mockReturnValueOnce(requestA.promise)
      .mockReturnValueOnce(requestB.promise)

    const { result, rerender } = renderHook(
      ({ search }) => useAdminCustomers({ search }),
      { initialProps: { search: 'alice' } },
    )

    rerender({ search: 'bob' })

    await act(async () => {
      requestB.resolve(bobResponse)
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.customers[0].id).toBe('u2')

    // The older request A now fails after B already succeeded.
    await act(async () => {
      requestA.reject(new Error('Network error'))
    })

    expect(result.current.error).toBe('')
    expect(result.current.customers[0].id).toBe('u2')
    expect(result.current.total).toBe(1)
    expect(result.current.loading).toBe(false)
  })
})
