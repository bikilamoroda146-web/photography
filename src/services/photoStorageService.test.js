import { describe, expect, it, vi } from 'vitest'
import { syncPhotoToPortfolio } from './photoStorageService.js'

const photo = {
  id: 'local-photo-1',
  title: 'A portrait',
  description: 'A quiet portrait session.',
  category: 'Portraits',
  featured: true,
  published: true,
  imageBlob: new Blob(['image'], { type: 'image/jpeg' }),
  imageUrl: 'indexeddb-photo:image-1',
}

function dependencies(overrides = {}) {
  return {
    upload: vi.fn().mockResolvedValue({
      ok: true,
      media: { mediaId: 'media-1', secureUrl: 'https://cloudinary.test/portrait.jpg' },
    }),
    create: vi.fn().mockResolvedValue({
      id: 'project-1',
      title: photo.title,
      description: photo.description,
      category: photo.category,
      mediaId: 'media-1',
      imageUrl: 'https://cloudinary.test/portrait.jpg',
      published: true,
      featured: true,
    }),
    updatePublished: vi.fn(),
    getBlob: vi.fn().mockResolvedValue(photo.imageBlob),
    persist: vi.fn().mockImplementation((value) => value),
    ...overrides,
  }
}

describe('syncPhotoToPortfolio', () => {
  it('uploads the original image and creates a linked published project', async () => {
    const deps = dependencies()

    const result = await syncPhotoToPortfolio(photo, { publish: true, ...deps })

    expect(deps.upload).toHaveBeenCalledWith(expect.any(File))
    expect(deps.create).toHaveBeenCalledWith({
      title: photo.title,
      description: photo.description,
      category: photo.category,
      mediaId: 'media-1',
      published: true,
      featured: true,
    })
    expect(result).toMatchObject({
      portfolioProjectId: 'project-1',
      mediaId: 'media-1',
      portfolioStatus: 'published',
      portfolioImageUrl: 'https://cloudinary.test/portrait.jpg',
    })
  })

  it('retains mediaId after project creation fails and retries without uploading again', async () => {
    const firstDeps = dependencies({
      create: vi.fn().mockRejectedValue(new Error('Project creation failed')),
    })

    await expect(syncPhotoToPortfolio(photo, { publish: true, ...firstDeps })).rejects.toThrow('Project creation failed')
    expect(firstDeps.persist).toHaveBeenLastCalledWith(expect.objectContaining({
      mediaId: 'media-1',
      portfolioStatus: 'media-uploaded',
    }))

    const retryPhoto = firstDeps.persist.mock.lastCall[0]
    const retryDeps = dependencies({
      upload: vi.fn(),
    })
    const result = await syncPhotoToPortfolio(retryPhoto, { publish: true, ...retryDeps })

    expect(retryDeps.upload).not.toHaveBeenCalled()
    expect(retryDeps.create).toHaveBeenCalledWith(expect.objectContaining({ mediaId: 'media-1', published: true }))
    expect(result.portfolioStatus).toBe('published')
  })

  it('does not create a duplicate project for an already published photo', async () => {
    const deps = dependencies()
    const alreadyPublished = { ...photo, mediaId: 'media-1', portfolioProjectId: 'project-1', portfolioStatus: 'published' }

    const result = await syncPhotoToPortfolio(alreadyPublished, { publish: true, ...deps })

    expect(deps.upload).not.toHaveBeenCalled()
    expect(deps.create).not.toHaveBeenCalled()
    expect(deps.updatePublished).not.toHaveBeenCalled()
    expect(result).toEqual(alreadyPublished)
  })

  it('publishes an existing backend draft without creating another project', async () => {
    const deps = dependencies({
      updatePublished: vi.fn().mockResolvedValue({ project: { ...photo, id: 'project-1', published: true, featured: true } }),
    })
    const draft = { ...photo, mediaId: 'media-1', portfolioProjectId: 'project-1', portfolioStatus: 'draft', published: false }

    const result = await syncPhotoToPortfolio(draft, { publish: true, ...deps })

    expect(deps.upload).not.toHaveBeenCalled()
    expect(deps.create).not.toHaveBeenCalled()
    expect(deps.updatePublished).toHaveBeenCalledWith('project-1', true)
    expect(result.portfolioStatus).toBe('published')
  })

  it('does not persist a portfolio linkage when media upload fails', async () => {
    const deps = dependencies({ upload: vi.fn().mockRejectedValue(new Error('Media upload failed')) })

    await expect(syncPhotoToPortfolio(photo, { publish: true, ...deps })).rejects.toThrow('Media upload failed')
    expect(deps.create).not.toHaveBeenCalled()
    expect(deps.persist).not.toHaveBeenCalled()
  })
})
