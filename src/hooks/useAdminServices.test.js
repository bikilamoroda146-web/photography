import { renderHook, act, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useAdminServices } from './useAdminServices.js'
import * as serviceApiService from '../services/serviceApiService.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(serviceApiService, 'getAdminServices')
  vi.spyOn(serviceApiService, 'createService')
  vi.spyOn(serviceApiService, 'updateService')
  vi.spyOn(serviceApiService, 'deleteService')
  vi.spyOn(serviceApiService, 'updateServiceActiveStatus')
  vi.spyOn(serviceApiService, 'uploadServiceImage')
})

afterEach(() => {
  if (origFetch) globalThis.fetch = origFetch
  vi.restoreAllMocks()
})

describe('useAdminServices', () => {
  it('fetches services on mount', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [
        { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: true, imageMediaId: null },
        { id: 'svc-2', name: 'Wedding Photography', description: 'Wedding sessions', active: false, imageMediaId: null },
      ],
    })

    const { result } = renderHook(() => useAdminServices())

    expect(result.current.loading).toBe(true)
    expect(result.current.services).toEqual([])

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.services).toHaveLength(2)
    expect(result.current.services[0].id).toBe('svc-1')
    expect(result.current.services[0].imageRef).toBe('studio')
    expect(result.current.error).toBe('')
    expect(serviceApiService.getAdminServices).toHaveBeenCalledTimes(1)
  })

  it('sets error on fetch failure', async () => {
    serviceApiService.getAdminServices.mockRejectedValue(
      new Error('Network error')
    )

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.services).toEqual([])
  })

  it('createService adds new service to list', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [{ id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: true, imageMediaId: null }],
    })
    serviceApiService.createService.mockResolvedValue({
      ok: true,
      service: { id: 'svc-2', name: 'Video Production', description: 'Video services', active: true, imageMediaId: null },
    })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    const newService = await act(async () => {
      return result.current.createService({
        name: 'Video Production',
        description: 'Video services',
        pricingType: 'FIXED',
        fixedPrice: '3000.00',
        currency: 'ETB',
      })
    })

    expect(newService.id).toBe('svc-2')
    expect(result.current.services).toHaveLength(2)
    expect(result.current.services[0].name).toBe('Portrait Photography')
    expect(result.current.services[1].name).toBe('Video Production')
    expect(serviceApiService.createService).toHaveBeenCalledWith({
      name: 'Video Production',
      description: 'Video services',
      pricingType: 'FIXED',
      fixedPrice: '3000.00',
      currency: 'ETB',
    })
  })

  it('createService throws on API error', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [],
    })
    const apiError = new Error('Validation failed')
    apiError.status = 400
    serviceApiService.createService.mockRejectedValue(apiError)

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await expect(act(async () => {
      await result.current.createService({ name: 'Test' })
    })).rejects.toThrow('Validation failed')
  })

  it('updateService updates service in list', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [{ id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: true, imageMediaId: null }],
    })
    serviceApiService.updateService.mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Updated Portrait', description: 'Updated sessions', active: true, imageMediaId: null },
    })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.updateService('svc-1', { name: 'Updated Portrait' })
    })

    expect(result.current.services[0].name).toBe('Updated Portrait')
    expect(serviceApiService.updateService).toHaveBeenCalledWith('svc-1', { name: 'Updated Portrait' })
  })

  it('deleteService deactivates service in list', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [{ id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: true, imageMediaId: null }],
    })
    serviceApiService.deleteService.mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: false, imageMediaId: null },
      message: 'Service deactivated.',
    })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.deleteService('svc-1')
    })

    expect(result.current.services[0].active).toBe(false)
    expect(serviceApiService.deleteService).toHaveBeenCalledWith('svc-1')
  })

  it('setActive activates service', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [{ id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: false, imageMediaId: null }],
    })
    serviceApiService.updateServiceActiveStatus.mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: true, imageMediaId: null },
    })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.setActive('svc-1', true)
    })

    expect(result.current.services[0].active).toBe(true)
    expect(serviceApiService.updateServiceActiveStatus).toHaveBeenCalledWith('svc-1', true)
  })

  it('setActive deactivates service', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [{ id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: true, imageMediaId: null }],
    })
    serviceApiService.updateServiceActiveStatus.mockResolvedValue({
      ok: true,
      service: { id: 'svc-1', name: 'Portrait Photography', description: 'Portrait sessions', active: false, imageMediaId: null },
    })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.setActive('svc-1', false)
    })

    expect(result.current.services[0].active).toBe(false)
    expect(serviceApiService.updateServiceActiveStatus).toHaveBeenCalledWith('svc-1', false)
  })

  it('refetch reloads services', async () => {
    serviceApiService.getAdminServices
      .mockResolvedValueOnce({ ok: true, services: [{ id: 'svc-1', name: 'Portrait Photography', active: true, imageMediaId: null }] })
      .mockResolvedValueOnce({ ok: true, services: [{ id: 'svc-1', name: 'Portrait Photography', active: false, imageMediaId: null }] })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.services[0].active).toBe(true)

    await act(async () => {
      await result.current.refetch()
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.services[0].active).toBe(false)
    expect(serviceApiService.getAdminServices).toHaveBeenCalledTimes(2)
  })

  it('preserves imageMediaId and imageUrl in transformed services', async () => {
    serviceApiService.getAdminServices.mockResolvedValue({
      ok: true,
      services: [
        {
          id: 'svc-1',
          name: 'Portrait Photography',
          description: 'Portrait sessions',
          pricingType: 'CUSTOM',
          active: true,
          imageMediaId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
          imageUrl: 'https://cloudinary.com/service.jpg',
        },
        {
          id: 'svc-2',
          name: 'Wedding Photography',
          description: 'Wedding sessions',
          pricingType: 'CUSTOM',
          active: true,
          imageMediaId: null,
          imageUrl: null,
        },
      ],
    })

    const { result } = renderHook(() => useAdminServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.services[0].imageMediaId).toBe('a1b2c3d4-e5f6-7890-abcd-ef1234567890')
    expect(result.current.services[0].imageUrl).toBe('https://cloudinary.com/service.jpg')
    expect(result.current.services[0].imageRef).toBe('studio')
    expect(result.current.services[1].imageMediaId).toBeNull()
    expect(result.current.services[1].imageUrl).toBeNull()
  })

  it('uploadImage delegates to uploadServiceImage and returns media', async () => {
    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })
    const media = {
      mediaId: 'media-1',
      publicId: 'test-service-public-id',
      secureUrl: 'https://cloudinary.com/service.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024,
      width: 1920,
      height: 1080,
    }
    serviceApiService.getAdminServices.mockResolvedValue({ ok: true, services: [] })
    serviceApiService.uploadServiceImage.mockResolvedValue({ ok: true, media })

    const { result } = renderHook(() => useAdminServices())
    await waitFor(() => expect(result.current.loading).toBe(false))

    const uploaded = await act(async () => result.current.uploadImage(file))

    expect(serviceApiService.uploadServiceImage).toHaveBeenCalledWith(file)
    expect(uploaded).toEqual(media)
  })
})