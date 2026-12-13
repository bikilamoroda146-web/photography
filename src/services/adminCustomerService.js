import { apiClient, ApiError } from './apiClient.js'

export async function listAdminCustomers({ search = '', sort = 'name', page = 1, limit = 25 } = {}) {
  const params = new URLSearchParams()
  const trimmedSearch = typeof search === 'string' ? search.trim() : ''
  if (trimmedSearch) {
    params.set('search', trimmedSearch)
  }
  params.set('sort', sort)
  params.set('page', String(page))
  params.set('limit', String(limit))

  const response = await apiClient.get(`/api/admin/customers?${params.toString()}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to list customers', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}
