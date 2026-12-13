import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { listAdminCustomers } from './adminCustomerService.js'
import { apiClient, ApiError } from './apiClient.js'

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('listAdminCustomers', () => {
  it('requests the default first page sorted by name', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      customers: [],
      page: 1,
      limit: 25,
      total: 0,
    })

    const result = await listAdminCustomers()

    expect(getSpy).toHaveBeenCalledWith('/api/admin/customers?sort=name&page=1&limit=25')
    expect(result).toEqual({ ok: true, customers: [], page: 1, limit: 25, total: 0 })
  })

  it('passes search, sort, page, and limit query parameters', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      customers: [{ id: 'u1', email: 'alice@example.com' }],
      page: 2,
      limit: 10,
      total: 21,
    })

    const result = await listAdminCustomers({ search: ' alice ', sort: 'recent', page: 2, limit: 10 })

    expect(getSpy).toHaveBeenCalledWith('/api/admin/customers?search=alice&sort=recent&page=2&limit=10')
    expect(result.total).toBe(21)
    expect(result.customers).toHaveLength(1)
  })

  it('URL-encodes the search term', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({ ok: true, customers: [], page: 1, limit: 25, total: 0 })

    await listAdminCustomers({ search: 'a@b.com' })

    expect(getSpy).toHaveBeenCalledWith('/api/admin/customers?search=a%40b.com&sort=name&page=1&limit=25')
  })

  it('propagates ApiError from the client', async () => {
    const error = new ApiError('Forbidden', { status: 403, code: 'FORBIDDEN' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(listAdminCustomers()).rejects.toThrow(ApiError)
  })
})
