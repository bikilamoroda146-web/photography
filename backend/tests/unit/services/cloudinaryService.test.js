import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../src/config/cloudinary.js', () => {
  return {
    cloudinary: {
      uploader: {
        upload_stream: vi.fn(),
        destroy: vi.fn(),
      },
    },
    isCloudinaryConfigured: vi.fn(() => true),
  }
})

import { cloudinary, isCloudinaryConfigured } from '../../../src/config/cloudinary.js'
import {
  validateImageFile,
  uploadImage,
  deleteImage,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE,
} from '../../../src/services/cloudinaryService.js'

const mockUploadStream = cloudinary.uploader.upload_stream
const mockDestroy = cloudinary.uploader.destroy

beforeEach(() => {
  vi.resetAllMocks()
  isCloudinaryConfigured.mockReturnValue(true)
})

describe('cloudinaryService.js', () => {
  describe('constants', () => {
    it('defines allowed MIME types', () => {
      expect(ALLOWED_MIME_TYPES).toContain('image/jpeg')
      expect(ALLOWED_MIME_TYPES).toContain('image/png')
      expect(ALLOWED_MIME_TYPES).toContain('image/webp')
    })

    it('defines max file size', () => {
      expect(MAX_FILE_SIZE).toBe(5 * 1024 * 1024)
    })
  })

  describe('validateImageFile', () => {
    it('accepts valid JPEG file', () => {
      const file = { mimetype: 'image/jpeg', size: 1000, buffer: Buffer.from('test') }
      expect(validateImageFile(file)).toBe(true)
    })

    it('accepts valid PNG file', () => {
      const file = { mimetype: 'image/png', size: 1000, buffer: Buffer.from('test') }
      expect(validateImageFile(file)).toBe(true)
    })

    it('accepts valid WebP file', () => {
      const file = { mimetype: 'image/webp', size: 1000, buffer: Buffer.from('test') }
      expect(validateImageFile(file)).toBe(true)
    })

    it('rejects missing file', () => {
      expect(() => validateImageFile(null)).toThrow('No image file provided.')
    })

    it('rejects unsupported MIME type', () => {
      const file = { mimetype: 'image/gif', size: 1000, buffer: Buffer.from('test') }
      expect(() => validateImageFile(file)).toThrow('Only JPEG, PNG, and WebP images are allowed.')
    })

    it('rejects file over size limit', () => {
      const file = { mimetype: 'image/jpeg', size: MAX_FILE_SIZE + 1, buffer: Buffer.from('test') }
      expect(() => validateImageFile(file)).toThrow('Image file must be smaller than 5 MB.')
    })

    it('rejects empty buffer', () => {
      const file = { mimetype: 'image/jpeg', size: 0, buffer: Buffer.alloc(0) }
      expect(() => validateImageFile(file)).toThrow('Image file is empty.')
    })
  })

  describe('uploadImage', () => {
    it('uploads image successfully and returns metadata', async () => {
      const buffer = Buffer.from('fake-image-data')
      const mockResult = {
        public_id: 'sami-photography/avatars/avatar_123',
        url: 'http://res.cloudinary.com/test/image/upload/v123/avatar_123.jpg',
        secure_url: 'https://res.cloudinary.com/test/image/upload/v123/avatar_123.jpg',
        format: 'jpg',
        bytes: 1024,
        width: 512,
        height: 512,
      }

      mockUploadStream.mockImplementation((options, callback) => {
        const stream = {
          end: vi.fn((data) => {
            callback(null, mockResult)
          }),
        }
        return stream
      })

      const result = await uploadImage(buffer)

      expect(result.publicId).toBe(mockResult.public_id)
      expect(result.secureUrl).toBe(mockResult.secure_url)
      expect(result.sizeBytes).toBe(1024)
      expect(result.width).toBe(512)
      expect(result.height).toBe(512)
    })

    it('rejects when Cloudinary is not configured', async () => {
      isCloudinaryConfigured.mockReturnValue(false)

      await expect(uploadImage(Buffer.from('fake-image-data'))).rejects.toThrow(
        'Image upload service is not configured.'
      )
      expect(mockUploadStream).not.toHaveBeenCalled()
    })

    it('wraps synchronous SDK throws with a generic message', async () => {
      mockUploadStream.mockImplementation(() => {
        throw new Error('Must supply api_key')
      })

      await expect(uploadImage(Buffer.from('fake-image-data'))).rejects.toThrow('Cloudinary upload failed.')
    })

    it('rejects when Cloudinary upload fails', async () => {
      const buffer = Buffer.from('fake-image-data')

      mockUploadStream.mockImplementation((options, callback) => {
        const stream = {
          end: vi.fn((data) => {
            callback(new Error('Upload error'), null)
          }),
        }
        return stream
      })

      await expect(uploadImage(buffer)).rejects.toThrow('Cloudinary upload failed.')
    })

    it('rejects when Cloudinary returns no result', async () => {
      const buffer = Buffer.from('fake-image-data')

      mockUploadStream.mockImplementation((options, callback) => {
        const stream = {
          end: vi.fn((data) => {
            callback(null, null)
          }),
        }
        return stream
      })

      await expect(uploadImage(buffer)).rejects.toThrow('Cloudinary upload returned no result.')
    })
  })

  describe('deleteImage', () => {
    it('deletes image successfully', async () => {
      mockDestroy.mockResolvedValue({ result: 'ok' })

      await expect(deleteImage('public-id-123')).resolves.toEqual({ result: 'ok' })
      expect(mockDestroy).toHaveBeenCalledWith('public-id-123')
    })

    it('handles not found as success', async () => {
      mockDestroy.mockResolvedValue({ result: 'not found' })

      await expect(deleteImage('public-id-123')).resolves.toEqual({ result: 'not found' })
    })

    it('rejects on deletion failure', async () => {
      mockDestroy.mockResolvedValue({ result: 'error' })

      await expect(deleteImage('public-id-123')).rejects.toThrow('Cloudinary deletion failed.')
    })

    it('rejects when Cloudinary is not configured', async () => {
      isCloudinaryConfigured.mockReturnValue(false)

      await expect(deleteImage('public-id-123')).rejects.toThrow(
        'Image upload service is not configured.'
      )
      expect(mockDestroy).not.toHaveBeenCalled()
    })

    it('wraps SDK deletion rejections with a generic message', async () => {
      mockDestroy.mockRejectedValue(new Error('Must supply api_key'))

      await expect(deleteImage('public-id-123')).rejects.toThrow('Cloudinary deletion failed.')
    })
  })
})
