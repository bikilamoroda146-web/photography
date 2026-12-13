import { cloudinary, isCloudinaryConfigured } from '../config/cloudinary.js'

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_FILE_SIZE = 5 * 1024 * 1024

export function validateImageFile(file) {
  if (!file) {
    throw new Error('No image file provided.')
  }
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    throw new Error('Only JPEG, PNG, and WebP images are allowed.')
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error('Image file must be smaller than 5 MB.')
  }
  if (!file.buffer || file.buffer.length === 0) {
    throw new Error('Image file is empty.')
  }
  return true
}

export function uploadImage(buffer, options = {}) {
  if (!isCloudinaryConfigured()) {
    return Promise.reject(new Error('Image upload service is not configured.'))
  }

  return new Promise((resolve, reject) => {
    try {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'image',
          folder: 'sami-photography/avatars',
          ...options,
        },
        (error, result) => {
          if (error) {
            reject(new Error('Cloudinary upload failed.'))
            return
          }
          if (!result) {
            reject(new Error('Cloudinary upload returned no result.'))
            return
          }
          resolve({
            publicId: result.public_id,
            url: result.url,
            secureUrl: result.secure_url,
            mimeType: result.format ? `image/${result.format}` : null,
            sizeBytes: result.bytes,
            width: result.width,
            height: result.height,
          })
        }
      )
      uploadStream.end(buffer)
    } catch {
      reject(new Error('Cloudinary upload failed.'))
    }
  })
}

export function deleteImage(publicId) {
  if (!isCloudinaryConfigured()) {
    return Promise.reject(new Error('Image upload service is not configured.'))
  }

  let destroyPromise
  try {
    destroyPromise = cloudinary.uploader.destroy(publicId)
  } catch {
    return Promise.reject(new Error('Cloudinary deletion failed.'))
  }

  return destroyPromise
    .then((result) => {
      if (result.result !== 'ok' && result.result !== 'not found') {
        throw new Error('Cloudinary deletion failed.')
      }
      return result
    })
    .catch((error) => {
      if (error.message === 'Cloudinary deletion failed.') {
        throw error
      }
      throw new Error('Cloudinary deletion failed.')
    })
}

export { ALLOWED_MIME_TYPES, MAX_FILE_SIZE }
