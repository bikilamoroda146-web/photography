import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getPublicPortfolioProjects,
  getAdminPortfolioProjects,
  getAdminPortfolioProjectById,
  createPortfolioProject,
  updatePortfolioProject,
  updatePortfolioPublishedStatus,
  updateBulkPortfolioPublished,
  deletePortfolioProject,
  uploadPortfolioImage,
} from './portfolioApiService.js'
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

describe('getPublicPortfolioProjects', () => {
  it('GETs from /api/portfolio', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Published Project', category: 'Portraits', published: true, featured: false, mediaId: null, description: 'Desc' },
        { id: 'photo-2', title: 'Another Project', category: 'Weddings', published: true, featured: true, mediaId: 'media-1', description: 'Desc' },
      ],
    })

    const result = await getPublicPortfolioProjects()

    expect(getSpy).toHaveBeenCalledWith('/api/portfolio')
    expect(result.ok).toBe(true)
    expect(result.projects).toHaveLength(2)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Unauthorized', { status: 401, code: 'UNAUTHORIZED' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getPublicPortfolioProjects()).rejects.toThrow(ApiError)
  })
})

describe('getAdminPortfolioProjects', () => {
  it('GETs from /api/admin/portfolio', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      projects: [
        { id: 'photo-1', title: 'Published', published: true },
        { id: 'photo-2', title: 'Draft', published: false },
      ],
    })

    const result = await getAdminPortfolioProjects()

    expect(getSpy).toHaveBeenCalledWith('/api/admin/portfolio')
    expect(result.ok).toBe(true)
    expect(result.projects).toHaveLength(2)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Forbidden', { status: 403, code: 'FORBIDDEN' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getAdminPortfolioProjects()).rejects.toThrow(ApiError)
  })
})

describe('getAdminPortfolioProjectById', () => {
  it('GETs from /api/admin/portfolio/:id', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'Test', category: 'Portraits', published: true, featured: false, mediaId: null, description: 'Desc' },
    })

    const result = await getAdminPortfolioProjectById('photo-1')

    expect(getSpy).toHaveBeenCalledWith('/api/admin/portfolio/photo-1')
    expect(result.ok).toBe(true)
    expect(result.project.id).toBe('photo-1')
  })

  it('throws ApiError on 404', async () => {
    const error = new ApiError('Project not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(error)

    await expect(getAdminPortfolioProjectById('nonexistent')).rejects.toThrow(ApiError)
  })
})

describe('createPortfolioProject', () => {
  it('POSTs to /api/admin/portfolio with project data', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      project: { id: 'photo-new', title: 'New Project', description: 'Description', category: 'Portraits', mediaId: '550e8400-e29b-41d4-a716-446655440000', published: false, featured: false },
    })

    const result = await createPortfolioProject({
      title: 'New Project',
      description: 'Description',
      category: 'Portraits',
      mediaId: '550e8400-e29b-41d4-a716-446655440000',
    })

    expect(postSpy).toHaveBeenCalledWith('/api/admin/portfolio', {
      title: 'New Project',
      description: 'Description',
      category: 'Portraits',
      mediaId: '550e8400-e29b-41d4-a716-446655440000',
    })
    expect(result.ok).toBe(true)
    expect(result.project.title).toBe('New Project')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Validation failed', { status: 400, code: 'BAD_REQUEST' })
    vi.spyOn(apiClient, 'post').mockRejectedValue(error)

    await expect(createPortfolioProject({ title: 'Test' })).rejects.toThrow(ApiError)
  })
})

describe('updatePortfolioProject', () => {
  it('PUTs to /api/admin/portfolio/:id with data', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'Updated Project', description: 'Updated', category: 'Portraits', mediaId: '550e8400-e29b-41d4-a716-446655440000', published: true, featured: false },
    })

    const result = await updatePortfolioProject('photo-1', {
      title: 'Updated Project',
      mediaId: '550e8400-e29b-41d4-a716-446655440000',
    })

    expect(putSpy).toHaveBeenCalledWith('/api/admin/portfolio/photo-1', {
      title: 'Updated Project',
      mediaId: '550e8400-e29b-41d4-a716-446655440000',
    })
    expect(result.ok).toBe(true)
    expect(result.project.title).toBe('Updated Project')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Project not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updatePortfolioProject('photo-1', { title: 'Test' })).rejects.toThrow(ApiError)
  })
})

describe('updatePortfolioPublishedStatus', () => {
  it('PUTs to /api/admin/portfolio/:id/published with published field', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'Test Project', published: true },
    })

    const result = await updatePortfolioPublishedStatus('photo-1', true)

    expect(putSpy).toHaveBeenCalledWith('/api/admin/portfolio/photo-1/published', { published: true })
    expect(result.ok).toBe(true)
    expect(result.project.published).toBe(true)
  })

  it('unpublishes a project', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      project: { id: 'photo-1', title: 'Test Project', published: false },
    })

    const result = await updatePortfolioPublishedStatus('photo-1', false)

    expect(putSpy).toHaveBeenCalledWith('/api/admin/portfolio/photo-1/published', { published: false })
    expect(result.ok).toBe(true)
    expect(result.project.published).toBe(false)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Project not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updatePortfolioPublishedStatus('photo-1', true)).rejects.toThrow(ApiError)
  })
})

describe('updateBulkPortfolioPublished', () => {
  it('PUTs to /api/admin/portfolio/bulk-published with published=true', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({ ok: true, updated: 3, published: true })

    const result = await updateBulkPortfolioPublished(true)

    expect(putSpy).toHaveBeenCalledWith('/api/admin/portfolio/bulk-published', { published: true })
    expect(result).toEqual({ ok: true, updated: 3, published: true })
  })

  it('PUTs with published=false to unpublish all', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({ ok: true, updated: 2, published: false })

    const result = await updateBulkPortfolioPublished(false)

    expect(putSpy).toHaveBeenCalledWith('/api/admin/portfolio/bulk-published', { published: false })
    expect(result.updated).toBe(2)
    expect(result.published).toBe(false)
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Forbidden', { status: 403, code: 'FORBIDDEN' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(error)

    await expect(updateBulkPortfolioPublished(true)).rejects.toThrow(ApiError)
  })
})

describe('deletePortfolioProject', () => {
  it('DELETEs to /api/admin/portfolio/:id', async () => {
    const deleteSpy = vi.spyOn(apiClient, 'delete').mockResolvedValue({
      ok: true,
      message: 'Portfolio project deleted.',
    })

    const result = await deletePortfolioProject('photo-1')

    expect(deleteSpy).toHaveBeenCalledWith('/api/admin/portfolio/photo-1')
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Portfolio project deleted.')
  })

  it('throws ApiError on failure', async () => {
    const error = new ApiError('Project not found', { status: 404, code: 'NOT_FOUND' })
    vi.spyOn(apiClient, 'delete').mockRejectedValue(error)

    await expect(deletePortfolioProject('photo-1')).rejects.toThrow(ApiError)
  })
})

describe('uploadPortfolioImage', () => {
  it('uploads FormData to /api/admin/portfolio/upload via apiClient.upload', async () => {
    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })
    const uploadSpy = vi.spyOn(apiClient, 'upload').mockResolvedValue({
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

    const result = await uploadPortfolioImage(file)

    expect(uploadSpy).toHaveBeenCalledWith('/api/admin/portfolio/upload', expect.any(FormData))
    const formData = uploadSpy.mock.calls[0][1]
    expect(formData.get('image')).toBe(file)
    expect(result.ok).toBe(true)
    expect(result.media.mediaId).toBe('media-1')
    expect(result.media.secureUrl).toBe('https://cloudinary.com/test.jpg')
  })

  it('throws ApiError on failure', async () => {
    const file = new File(['test'], 'test.jpg', { type: 'image/jpeg' })
    const error = new ApiError('Upload failed', { status: 500, code: 'INTERNAL_SERVER_ERROR' })
    vi.spyOn(apiClient, 'upload').mockRejectedValue(error)

    await expect(uploadPortfolioImage(file)).rejects.toThrow(ApiError)
  })
})