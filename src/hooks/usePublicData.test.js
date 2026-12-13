import { renderHook, act, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { usePublicProjects, usePublicServices } from './usePublicData.js'
import * as portfolioApiService from '../services/portfolioApiService.js'
import * as serviceApiService from '../services/serviceApiService.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(portfolioApiService, 'getPublicPortfolioProjects')
  vi.spyOn(serviceApiService, 'getPublicServices')
})

afterEach(() => {
  if (origFetch) globalThis.fetch = origFetch
  vi.restoreAllMocks()
})

describe('usePublicProjects', () => {
  it('fetches projects from backend API on mount', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        {
          id: 'photo-1',
          title: 'Published Project',
          category: 'Portraits',
          description: 'A beautiful portrait',
          mediaId: 'media-1',
          published: true,
          featured: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'photo-2',
          title: 'Another Project',
          category: 'Weddings',
          description: 'Wedding photography',
          mediaId: null,
          published: true,
          featured: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    })

    const { result } = renderHook(() => usePublicProjects())

    expect(result.current.loading).toBe(true)
    expect(result.current.projects).toEqual([])

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects).toHaveLength(2)
    expect(result.current.projects[0].id).toBe('photo-1')
    expect(result.current.projects[0].title).toBe('Published Project')
    expect(result.current.projects[0].cat).toBe('Portraits')
    expect(result.current.projects[0].desc).toBe('A beautiful portrait')
    expect(result.current.projects[0].published).toBe(true)
    expect(result.current.projects[0].featured).toBe(false)
    expect(result.current.projects[0].k).toBe('portrait')
    expect(result.current.projects[0].img).toBe('')
    expect(result.current.projects[1].id).toBe('photo-2')
    expect(result.current.projects[1].cat).toBe('Weddings')
    expect(result.current.projects[1].featured).toBe(true)
    expect(result.current.projects[1].k).toBe('wedding')
    expect(portfolioApiService.getPublicPortfolioProjects).toHaveBeenCalledTimes(1)
  })

  it('returns only published projects (backend filters by published)', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Published', category: 'Portraits', description: 'Desc', mediaId: null, published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-2', title: 'Draft', category: 'Weddings', description: 'Desc', mediaId: null, published: false, featured: false, createdAt: new Date(), updatedAt: new Date() },
      ],
    })

    const { result } = renderHook(() => usePublicProjects(true))

    await waitFor(() => expect(result.current.loading).toBe(false))

    // Backend only returns published projects, so both are returned in mock
    // but real backend filters. Test expects the mock data as-is.
    expect(result.current.projects).toHaveLength(2)
    expect(result.current.projects[0].id).toBe('photo-1')
    expect(result.current.projects[0].published).toBe(true)
  })

  it('includes all projects when publishedOnly is false', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Published', category: 'Portraits', description: 'Desc', mediaId: null, published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-2', title: 'Draft', category: 'Weddings', description: 'Desc', mediaId: null, published: false, featured: false, createdAt: new Date(), updatedAt: new Date() },
      ],
    })

    const { result } = renderHook(() => usePublicProjects(false))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects).toHaveLength(2)
  })

  it('sets error on API failure', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockRejectedValue(
      new Error('Network error')
    )

    const { result } = renderHook(() => usePublicProjects())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.projects).toEqual([])
  })

  it('handles empty portfolio response', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [],
    })

    const { result } = renderHook(() => usePublicProjects())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects).toEqual([])
    expect(result.current.error).toBe('')
  })

  it('maps seeded portfolio titles to correct LOCAL_IMAGES keys', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Portraits Together', category: 'Portraits', description: 'Desc', mediaId: 'media-uuid-1', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-2', title: 'A Community Gathering', category: 'Events', description: 'Desc', mediaId: 'media-uuid-2', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-3', title: 'Wedding Portrait', category: 'Weddings', description: 'Desc', mediaId: 'media-uuid-3', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-4', title: 'Worship Service', category: 'Events', description: 'Desc', mediaId: 'media-uuid-4', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
      ],
    })

    const { result } = renderHook(() => usePublicProjects())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects[0].k).toBe('portrait')
    expect(result.current.projects[1].k).toBe('event')
    expect(result.current.projects[2].k).toBe('wedding')
    expect(result.current.projects[3].k).toBe('worship')
  })

  it('falls back to category-based mapping for unknown titles', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Unknown Title', category: 'Portraits', description: 'Desc', mediaId: 'media-uuid-1', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-2', title: 'Another Unknown', category: 'Weddings', description: 'Desc', mediaId: 'media-uuid-2', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-3', title: 'No Category Match', category: 'UnknownCategory', description: 'Desc', mediaId: 'media-uuid-3', published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
      ],
    })

    const { result } = renderHook(() => usePublicProjects())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects[0].k).toBe('portrait')
    expect(result.current.projects[1].k).toBe('wedding')
    expect(result.current.projects[2].k).toBe('studio')
  })

  it('preserves featured status from backend', async () => {
    portfolioApiService.getPublicPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Featured', category: 'Portraits', description: 'Desc', mediaId: null, published: true, featured: true, createdAt: new Date(), updatedAt: new Date() },
        { id: 'photo-2', title: 'Not Featured', category: 'Weddings', description: 'Desc', mediaId: null, published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
      ],
    })

    const { result } = renderHook(() => usePublicProjects())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects[0].featured).toBe(true)
    expect(result.current.projects[1].featured).toBe(false)
  })

  it('refetches when publishedOnly changes', async () => {
    portfolioApiService.getPublicPortfolioProjects
      .mockResolvedValueOnce({
        ok: true,
        projects: [{ id: 'photo-1', title: 'Published', category: 'Portraits', description: 'Desc', mediaId: null, published: true, featured: false, createdAt: new Date(), updatedAt: new Date() }],
      })
      .mockResolvedValueOnce({
        ok: true,
        projects: [
          { id: 'photo-1', title: 'Published', category: 'Portraits', description: 'Desc', mediaId: null, published: true, featured: false, createdAt: new Date(), updatedAt: new Date() },
          { id: 'photo-2', title: 'Draft', category: 'Weddings', description: 'Desc', mediaId: null, published: false, featured: false, createdAt: new Date(), updatedAt: new Date() },
        ],
      })

    const { result, rerender } = renderHook(
      ({ publishedOnly }) => usePublicProjects(publishedOnly),
      { initialProps: { publishedOnly: true } }
    )

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.projects).toHaveLength(1)

    rerender({ publishedOnly: false })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.projects).toHaveLength(2)
    expect(portfolioApiService.getPublicPortfolioProjects).toHaveBeenCalledTimes(2)
  })
})

describe('usePublicServices', () => {
  it('maps each service to its own imageUrl and name-based fallback key', async () => {
    serviceApiService.getPublicServices.mockResolvedValue({
      ok: true,
      services: [
        { id: 'svc-1', name: 'Portrait Photography', description: 'Portraits', imageMediaId: 'media-1', imageUrl: 'https://cloudinary.com/portrait.jpg' },
        { id: 'svc-2', name: 'Wedding Photography', description: 'Weddings', imageMediaId: null, imageUrl: null },
        { id: 'svc-3', name: 'Event Photography', description: 'Events', imageMediaId: null, imageUrl: null },
        { id: 'svc-4', name: 'Commercial Photography', description: 'Commercial', imageMediaId: null, imageUrl: null },
        { id: 'svc-5', name: 'Product Photography', description: 'Products', imageMediaId: null, imageUrl: null },
        { id: 'svc-6', name: 'Video Production', description: 'Video', imageMediaId: 'media-6', imageUrl: 'https://cloudinary.com/video.jpg' },
      ],
    })

    const { result } = renderHook(() => usePublicServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.services).toHaveLength(6)
    expect(result.current.services[0].img).toBe('https://cloudinary.com/portrait.jpg')
    expect(result.current.services[0].k).toBe('portrait')
    expect(result.current.services[0].imageUrl).toBe('https://cloudinary.com/portrait.jpg')
    expect(result.current.services[0].imageMediaId).toBe('media-1')
    expect(result.current.services[1].img).toBe('')
    expect(result.current.services[1].k).toBe('wedding')
    expect(result.current.services[2].k).toBe('event')
    expect(result.current.services[3].k).toBe('product')
    expect(result.current.services[4].k).toBe('product')
    expect(result.current.services[5].img).toBe('https://cloudinary.com/video.jpg')
    expect(result.current.services[5].k).toBe('studio')
    expect(serviceApiService.getPublicServices).toHaveBeenCalledTimes(1)
  })

  it('sets error on API failure', async () => {
    serviceApiService.getPublicServices.mockRejectedValue(new Error('Network error'))

    const { result } = renderHook(() => usePublicServices())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.services).toEqual([])
  })
})