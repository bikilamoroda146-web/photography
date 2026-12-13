import { z } from 'zod'

const uuidSchema = z.string().uuid('Invalid UUID format.')

export const createPortfolioProjectSchema = z
  .object({
    title: z.string().trim().min(1, 'Project title is required.').max(255, 'Project title must be 255 characters or fewer.'),
    category: z.string().trim().min(1, 'Category is required.').max(100, 'Category must be 100 characters or fewer.'),
    description: z.string().trim().min(1, 'Description is required.').max(3000, 'Description must be 3,000 characters or fewer.'),
    mediaId: uuidSchema,
    published: z.boolean().optional().default(false),
    featured: z.boolean().optional().default(false),
  })
  .strict()

export const updatePortfolioProjectSchema = z
  .object({
    title: z.string().trim().min(1, 'Project title is required.').max(255, 'Project title must be 255 characters or fewer.').optional(),
    category: z.string().trim().min(1, 'Category is required.').max(100, 'Category must be 100 characters or fewer.').optional(),
    description: z.string().trim().min(1, 'Description is required.').max(3000, 'Description must be 3,000 characters or fewer.').optional(),
    mediaId: uuidSchema.optional(),
    published: z.boolean().optional(),
    featured: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided for update.' }
  )

export const updatePortfolioPublishedSchema = z
  .object({
    published: z.boolean(),
  })
  .strict()

export const bulkUpdatePortfolioPublishedSchema = z
  .object({
    published: z.boolean(),
  })
  .strict()