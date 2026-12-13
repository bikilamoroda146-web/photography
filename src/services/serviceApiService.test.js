import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getPublicServices,
  getPublicServiceById,
  getAdminServices,
  createService,
  updateService,
  deleteService,
  updateServiceActiveStatus,
  uploadServiceImage,
} from './serviceApiService.js'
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

describe('getPublicServices', () => {
  it('GETs from /api/services', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      services: [
        { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', pricingType: 'FIXED', fixedPrice: '1500.00', currency: 'ETB', active: true },
        { id: 'svc-2', name: 'Wedding Photography', description: 'Wedding sessions', pricingType: 'FIXED', fixedPrice: '5000.00', currency: 'ETB', active: true },
      ],
    })

    const result = await getPublicServices()

    expect(getSpy).toHaveBeenCalledWith('/api/services')
    expect(result.ok).toBe(true)
    expect(result.services).toHaveLength(2)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Unauthorized', { status: 401, code: 'UNAUTHORIZED' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getPublicServices()).rejects.toThrow(ApiError)
  })
})

describe('getPublicServiceById', () => {
  it('GETs from /api/services/:id', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', pricingType: 'FIXED', fixedPrice: '1500.00', currency: 'ETB', active: true },
    })

    const result = await getPublicServiceById('svc-1')

    expect(getSpy).toHaveBeenCalledWith('/api/services/svc-1')
    expect(result.ok).toBe(true)
    expect(result.service.id).toBe('svc-1')
  })

  it('throws ApiError on 404', async () => {
    const error = new ApiError('Service not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getPublicServiceById('nonexistent')).rejects.toThrow(ApiError)
  })
})

describe('getAdminServices', () => {
  it('GETs from /api/admin/services', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      services: [
        { id: 'svc-1', name: 'Portrait Photography', active: true },
        { id: 'svc-2', name: 'Wedding Photography', active: false },
      ],
    })

    const result = await getAdminServices()

    expect(getSpy).toHaveBeenCalledWith('/api/admin/services')
    expect(result.ok).toBe(true)
    expect(result.services).toHaveLength(2)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Forbidden', { status: 403, code: 'FORBIDDEN' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getAdminServices()).rejects.toThrow(ApiError)
  })
})

describe('createService', () => {
  it('POSTs to /api/admin/services with service data', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      service: { id: 'svc-new', name: 'New Service', description: 'Description', pricingType: 'FIXED', fixedPrice: '2000.00', currency: 'ETB', active: true },
    })

    const result = await createService({
      name: 'New Service',
      description: 'Description',
      pricingType: 'FIXED',
      fixedPrice: '2000.00',
      currency: 'ETB',
    })

    expect(postSpy).toHaveBeenCalledWith('/api/admin/services', {
      name: 'New Service',
      description: 'Description',
      pricingType: 'FIXED',
      fixedPrice: '2000.00',
      currency: 'ETB',
    })
    expect(result.ok).toBe(true)
    expect(result.service.name).toBe('New Service')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Validation failed', { status: 400, code: 'BAD_REQUEST' })
    vi.spyOn(apiClient, 'post').mockRejectedValue(error)

    await expect(createService({ name: 'Test' })).rejects.toThrow(ApiError)
  })
})

describe('updateService', () => {
  it('PUTs to /api/admin/services/:id with data', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Updated Service', description: 'Updated', pricingType: 'FIXED', fixedPrice: '2500.00', currency: 'ETB', active: true },
    })

    const result = await updateService('svc-1', {
      name: 'Updated Service',
      fixedPrice: '2500.00',
    })

    expect(putSpy).toHaveBeenCalledWith('/api/admin/services/svc-1', {
      name: 'Updated Service',
      fixedPrice: '2500.00',
    })
    expect(result.ok).toBe(true)
    expect(result.service.name).toBe('Updated Service')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Service not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updateService('svc-1', { name: 'Test' })).rejects.toThrow(ApiError)
  })
})

describe('deleteService', () => {
  it('DELETEs to /api/admin/services/:id', async () => {
    const deleteSpy = vi.spyOn(apiClient, 'delete').mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', active: false },
      message: 'Service deactivated.',
    })

    const result = await deleteService('svc-1')

    expect(deleteSpy).toHaveBeenCalledWith('/api/admin/services/svc-1')
    expect(result.ok).toBe(true)
    expect(result.service.active).toBe(false)
    expect(result.message).toBe('Service deactivated.')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Service not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'delete').mockRejectedValue(error)

    await expect(deleteService('svc-1')).rejects.toThrow(ApiError)
  })
})

describe('updateServiceActiveStatus', () => {
  it('PUTs to /api/admin/services/:id/active with active field', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', active: true },
    })

    const result = await updateServiceActiveStatus('svc-1', true)

    expect(putSpy).toHaveBeenCalledWith('/api/admin/services/svc-1/active', { active: true })
    expect(result.ok).toBe(true)
    expect(result.service.active).toBe(true)
  })

  it('deactivates a service', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', active: false },
    })

    const result = await updateServiceActiveStatus('svc-1', false)

    expect(putSpy).toHaveBeenCalledWith('/api/admin/services/svc-1/active', { active: false })
    expect(result.ok).toBe(true)
    expect(result.service.active).toBe(false)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Service not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updateServiceActiveStatus('svc-1', true)).rejects.toThrow(ApiError)
  })
})

describe('uploadServiceImage', () => {
  it('uploads FormData to /api/admin/services/upload via apiClient.upload', async () => {
    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })
    const uploadSpy = vi.spyOn(apiClient, 'upload').mockResolvedValue({
      ok: true,
      media: {
        mediaId: 'media-1',
        publicId: 'test-service-public-id',
        secureUrl: 'https://cloudinary.com/service.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        width: 1920,
        height: 1080,
      },
    })

    const result = await uploadServiceImage(file)

    expect(uploadSpy).toHaveBeenCalledWith('/api/admin/services/upload', expect.any(FormData))
    const formData = uploadSpy.mock.calls[0][1]
    expect(formData.get('image')).toBe(file)
    expect(result.ok).toBe(true)
    expect(result.media.mediaId).toBe('media-1')
    expect(result.media.secureUrl).toBe('https://cloudinary.com/service.jpg')
  })

  it('throws ApiError on failure', async () => {
    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })
    const error = new ApiError('Upload failed', { status: 500, code: 'INTERNAL_SERVER_ERROR' })
    vi.spyOn(apiClient, 'upload').mockRejectedValue(error)

    await expect(uploadServiceImage(file)).rejects.toThrow(ApiError)
  })
})