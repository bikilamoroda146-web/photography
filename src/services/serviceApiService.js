import { apiClient, ApiError } from './apiClient.js'

// Public service endpoints
export async function getPublicServices() {
  const response = await apiClient.get('/api/services')
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to load services', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function getPublicServiceById(serviceId) {
  const response = await apiClient.get(`/api/services/${serviceId}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Service not found', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

// Admin service endpoints
export async function getAdminServices() {
  const response = await apiClient.get('/api/admin/services')
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to load services', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function createService(data) {
  const response = await apiClient.post('/api/admin/services', data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to create service', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updateService(serviceId, data) {
  const response = await apiClient.put(`/api/admin/services/${serviceId}`, data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update service', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function deleteService(serviceId) {
  const response = await apiClient.delete(`/api/admin/services/${serviceId}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to deactivate service', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updateServiceActiveStatus(serviceId, active) {
  const response = await apiClient.put(`/api/admin/services/${serviceId}/active`, { active })
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update service status', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function uploadServiceImage(file) {
  const formData = new FormData()
  formData.append('image', file)

  const response = await apiClient.upload('/api/admin/services/upload', formData)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to upload image', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}