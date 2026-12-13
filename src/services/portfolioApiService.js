import { apiClient, ApiError } from './apiClient.js'

// Public portfolio endpoints
export async function getPublicPortfolioProjects() {
  const response = await apiClient.get('/api/portfolio')
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to load portfolio', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

// Admin portfolio endpoints
export async function getAdminPortfolioProjects() {
  const response = await apiClient.get('/api/admin/portfolio')
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to load portfolio', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function getAdminPortfolioProjectById(projectId) {
  const response = await apiClient.get(`/api/admin/portfolio/${projectId}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Project not found', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function createPortfolioProject(data) {
  const response = await apiClient.post('/api/admin/portfolio', data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to create project', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updatePortfolioProject(projectId, data) {
  const response = await apiClient.put(`/api/admin/portfolio/${projectId}`, data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update project', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updatePortfolioPublishedStatus(projectId, published) {
  const response = await apiClient.put(`/api/admin/portfolio/${projectId}/published`, { published })
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update project status', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updateBulkPortfolioPublished(published) {
  const response = await apiClient.put('/api/admin/portfolio/bulk-published', { published })
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update portfolio projects', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function deletePortfolioProject(projectId) {
  const response = await apiClient.delete(`/api/admin/portfolio/${projectId}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to delete project', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function uploadPortfolioImage(file) {
  const formData = new FormData()
  formData.append('image', file)

  const response = await apiClient.upload('/api/admin/portfolio/upload', formData)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to upload image', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}