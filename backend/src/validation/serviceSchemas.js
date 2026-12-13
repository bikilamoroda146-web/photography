import { z } from 'zod'

const pricingTypeEnum = z.enum(['FIXED', 'CUSTOM'])

const uuidSchema = z.string().uuid('Invalid UUID format.').nullable()

const currencySchema = z.string().trim().min(1).max(10)

const positiveDecimalString = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'Price must be a valid decimal with up to 2 decimal places.')
  .refine((val) => parseFloat(val) > 0, 'Price must be greater than 0.')

export const createServiceSchema = z
  .object({
    name: z.string().trim().min(1, 'Service name is required.').max(255, 'Service name must be 255 characters or fewer.'),
    description: z.string().trim().min(1, 'Description is required.').max(2000, 'Description must be 2,000 characters or fewer.'),
    pricingType: pricingTypeEnum,
    fixedPrice: positiveDecimalString.optional(),
    currency: currencySchema.default('ETB').optional(),
    imageMediaId: uuidSchema.optional(),
    active: z.boolean().optional().default(true),
  })
  .strict()
  .refine(
    (data) => {
      if (data.pricingType === 'FIXED' && !data.fixedPrice) {
        return false
      }
      if (data.pricingType === 'CUSTOM' && data.fixedPrice) {
        return false
      }
      return true
    },
    {
      message: 'Fixed price is required for FIXED pricing type and must not be provided for CUSTOM pricing type.',
      path: ['fixedPrice'],
    }
  )

export const updateServiceDetailsSchema = z
  .object({
    name: z.string().trim().min(1, 'Service name is required.').max(255, 'Service name must be 255 characters or fewer.').optional(),
    description: z.string().trim().min(1, 'Description is required.').max(2000, 'Description must be 2,000 characters or fewer.').optional(),
    pricingType: pricingTypeEnum.optional(),
    fixedPrice: positiveDecimalString.optional(),
    currency: currencySchema.optional(),
    imageMediaId: uuidSchema.optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided for update.' }
  )
  .refine(
    (data) => {
      if (data.pricingType === 'FIXED' && data.fixedPrice === undefined) {
        return false
      }
      if (data.pricingType === 'CUSTOM' && data.fixedPrice !== undefined) {
        return false
      }
      return true
    },
    {
      message: 'Fixed price is required for FIXED pricing type and must not be provided for CUSTOM pricing type.',
      path: ['fixedPrice'],
    }
  )

export const updateServiceActiveSchema = z
  .object({
    active: z.boolean(),
  })
  .strict()