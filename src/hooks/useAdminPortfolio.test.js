import { renderHook, act, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useAdminPortfolio } from './useAdminPortfolio.js'
import * as portfolioApiService from '../services/portfolioApiService.js'

const origFetch = globalThis.fetch

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(portfolioApiService, 'getAdminPortfolioProjects')
  vi.spyOn(portfolioApiService, 'createPortfolioProject')
  vi.spyOn(portfolioApiService, 'updatePortfolioProject')
  vi.spyOn(portfolioApiService, 'updatePortfolioPublishedStatus')
  vi.spyOn(portfolioApiService, 'updateBulkPortfolioPublished')
  vi.spyOn(portfolioApiService, 'deletePortfolioProject')
  vi.spyOn(portfolioApiService, 'uploadPortfolioImage')
})

afterEach(() => {
  if (origFetch) globalThis.fetch = origFetch
  vi.restoreAllMocks()
})

describe('useAdminPortfolio', () => {
  it('fetches projects on mount', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Published Project', category: 'Portraits', published: true, featured: false, mediaId: null, description: 'Desc' },
        { id: 'photo-2', title: 'Draft Project', category: 'Weddings', published: false, featured: true, mediaId: 'media-1', description: 'Desc' },
      ],
    })

    const { result } = renderHook(() => useAdminPortfolio())

    expect(result.current.loading).toBe(true)
    expect(result.current.projects).toEqual([])

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects).toHaveLength(2)
    expect(result.current.projects[0].id).toBe('photo-1')
    expect(result.current.error).toBe('')
    expect(portfolioApiService.getAdminPortfolioProjects).toHaveBeenCalledTimes(1)
  })

  it('sets error on fetch failure', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockRejectedValue(
      new Error('Network error')
    )

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Network error')
    expect(result.current.projects).toEqual([])
  })

  it('createProject adds new project to list', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [{ id: 'photo-1', title: 'Published Project', category: 'Portraits', published: true, mediaId: null, description: 'Desc' }],
    })
    portfolioApiService.createPortfolioProject.mockResolvedValue({
      ok: true,
      project: { id: 'photo-2', title: 'New Project', category: 'Weddings', published: false, mediaId: 'media-1', description: 'New desc' },
    })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    const newProject = await act(async () => {
      return result.current.createProject({
        title: 'New Project',
        description: 'New desc',
        category: 'Weddings',
        mediaId: 'media-1',
      })
    })

    expect(newProject.id).toBe('photo-2')
    expect(result.current.projects).toHaveLength(2)
    expect(result.current.projects[0].id).toBe('photo-2')
    expect(portfolioApiService.createPortfolioProject).toHaveBeenCalledWith({
      title: 'New Project',
      description: 'New desc',
      category: 'Weddings',
      mediaId: 'media-1',
    })
  })

  it('createProject throws on API error', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [],
    })
    const apiError = new Error('Validation failed')
    apiError.status = 400
    portfolioApiService.createPortfolioProject.mockRejectedValue(apiError)

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await expect(act(async () => {
      await result.current.createProject({ title: 'Test' })
    })).rejects.toThrow('Validation failed')
  })

  it('updateProject updates project in list', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [{ id: 'photo-1', title: 'Old Title', category: 'Portraits', published: true, mediaId: null, description: 'Old desc' }],
    })
    portfolioApiService.updatePortfolioProject.mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'New Title', category: 'Portraits', published: true, mediaId: 'media-1', description: 'Updated desc' },
    })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.updateProject('photo-1', { title: 'New Title' })
    })

    expect(result.current.projects[0].title).toBe('New Title')
    expect(portfolioApiService.updatePortfolioProject).toHaveBeenCalledWith('photo-1', { title: 'New Title' })
  })

  it('deleteProject removes project from list', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [{ id: 'photo-1', title: 'Project 1', published: true }],
    })
    portfolioApiService.deletePortfolioProject.mockResolvedValue({
      ok: true,
      message: 'Portfolio project deleted.',
    })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.deleteProject('photo-1')
    })

    expect(result.current.projects).toHaveLength(0)
    expect(portfolioApiService.deletePortfolioProject).toHaveBeenCalledWith('photo-1')
  })

  it('setPublished publishes a project', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [{ id: 'photo-1', title: 'Project 1', published: false }],
    })
    portfolioApiService.updatePortfolioPublishedStatus.mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'Project 1', published: true },
    })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.setPublished('photo-1', true)
    })

    expect(result.current.projects[0].published).toBe(true)
    expect(portfolioApiService.updatePortfolioPublishedStatus).toHaveBeenCalledWith('photo-1', true)
  })

  it('setPublished unpublishes a project', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [{ id: 'photo-1', title: 'Project 1', published: true }],
    })
    portfolioApiService.updatePortfolioPublishedStatus.mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'Project 1', published: false },
    })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.setPublished('photo-1', false)
    })

    expect(result.current.projects[0].published).toBe(false)
    expect(portfolioApiService.updatePortfolioPublishedStatus).toHaveBeenCalledWith('photo-1', false)
  })

  it('bulkSetPublished publishes all and refetches projects', async () => {
    portfolioApiService.getAdminPortfolioProjects
      .mockResolvedValueOnce({ ok: true, projects: [{ id: 'photo-1', title: 'Project 1', published: false }] })
      .mockResolvedValueOnce({ ok: true, projects: [{ id: 'photo-1', title: 'Project 1', published: true }] })
    portfolioApiService.updateBulkPortfolioPublished.mockResolvedValue({ ok: true, updated: 1, published: true })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    const response = await act(async () => result.current.bulkSetPublished(true))

    expect(response).toEqual({ ok: true, updated: 1, published: true })
    expect(portfolioApiService.updateBulkPortfolioPublished).toHaveBeenCalledWith(true)
    expect(result.current.projects[0].published).toBe(true)
    expect(portfolioApiService.getAdminPortfolioProjects).toHaveBeenCalledTimes(2)
  })

  it('bulkSetPublished unpublishes all and refetches projects', async () => {
    portfolioApiService.getAdminPortfolioProjects
      .mockResolvedValueOnce({ ok: true, projects: [{ id: 'photo-1', title: 'Project 1', published: true }] })
      .mockResolvedValueOnce({ ok: true, projects: [{ id: 'photo-1', title: 'Project 1', published: false }] })
    portfolioApiService.updateBulkPortfolioPublished.mockResolvedValue({ ok: true, updated: 1, published: false })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.bulkSetPublished(false)
    })

    expect(portfolioApiService.updateBulkPortfolioPublished).toHaveBeenCalledWith(false)
    expect(result.current.projects[0].published).toBe(false)
    expect(portfolioApiService.getAdminPortfolioProjects).toHaveBeenCalledTimes(2)
  })

  it('bulkSetPublished throws on API error without refetching', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [{ id: 'photo-1', title: 'Project 1', published: false }],
    })
    portfolioApiService.updateBulkPortfolioPublished.mockRejectedValue(new Error('Forbidden'))

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    await expect(act(async () => {
      await result.current.bulkSetPublished(true)
    })).rejects.toThrow('Forbidden')

    expect(result.current.projects[0].published).toBe(false)
    expect(portfolioApiService.getAdminPortfolioProjects).toHaveBeenCalledTimes(1)
  })

  it('refetch reloads projects', async () => {
    portfolioApiService.getAdminPortfolioProjects
      .mockResolvedValueOnce({ ok: true, projects: [{ id: 'photo-1', title: 'Project 1', published: true }] })
      .mockResolvedValueOnce({ ok: true, projects: [{ id: 'photo-1', title: 'Project 1', published: false }] })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.projects[0].published).toBe(true)

    await act(async () => {
      await result.current.refetch()
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.projects[0].published).toBe(false)
    expect(portfolioApiService.getAdminPortfolioProjects).toHaveBeenCalledTimes(2)
  })
})

describe('useAdminPortfolio uploadImage', () => {
  it('uploads image and returns media data', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [],
    })
    portfolioApiService.uploadPortfolioImage.mockResolvedValue({
      ok: true,
      media: {
        mediaId: 'media-1',
        publicId: 'test-public-id',
        secureUrl: 'https://cloudinary.com/test.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        width: 1920,
        height: 1080,
      },
    })

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })
    const media = await act(async () => {
      return result.current.uploadImage(file)
    })

    expect(media.mediaId).toBe('media-1')
    expect(media.secureUrl).toBe('https://cloudinary.com/test.jpg')
    expect(portfolioApiService.uploadPortfolioImage).toHaveBeenCalledWith(file)
  })

  it('throws on upload failure', async () => {
    portfolioApiService.getAdminPortfolioProjects.mockResolvedValue({
      ok: true,
      projects: [],
    })
    portfolioApiService.uploadPortfolioImage.mockRejectedValue(new Error('Upload failed'))

    const { result } = renderHook(() => useAdminPortfolio())

    await waitFor(() => expect(result.current.loading).toBe(false))

    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })

    await expect(act(async () => {
      await result.current.uploadImage(file)
    })).rejects.toThrow('Upload failed')
  })
})