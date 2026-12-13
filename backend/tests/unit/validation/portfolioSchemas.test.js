import { describe, it, expect } from 'vitest'
import {
  createPortfolioProjectSchema,
  updatePortfolioProjectSchema,
  updatePortfolioPublishedSchema,
} from '../../../src/validation/portfolioSchemas.js'

describe('createPortfolioProjectSchema', () => {
  const validData = {
    title: 'Test Project',
    category: 'Portraits',
    description: 'A beautiful portrait session.',
    mediaId: '550e8400-e29b-41d4-a716-446655440000',
  }

  it('passes with valid data', () => {
    const result = createPortfolioProjectSchema.safeParse(validData)
    expect(result.success).toBe(true)
    expect(result.data.published).toBe(false)
    expect(result.data.featured).toBe(false)
  })

  it('passes with published and featured true', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, published: true, featured: true })
    expect(result.success).toBe(true)
    expect(result.data.published).toBe(true)
    expect(result.data.featured).toBe(true)
  })

  it('fails with empty title', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, title: '' })
    expect(result.success).toBe(false)
    expect(result.error.issues[0].path).toEqual(['title'])
  })

  it('fails with missing title', () => {
    const result = createPortfolioProjectSchema.safeParse({ category: 'Portraits', description: 'Desc', mediaId: '550e8400-e29b-41d4-a716-446655440000' })
    expect(result.success).toBe(false)
  })

  it('fails with empty category', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, category: '' })
    expect(result.success).toBe(false)
  })

  it('fails with empty description', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, description: '' })
    expect(result.success).toBe(false)
  })

  it('fails with invalid mediaId (not UUID)', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, mediaId: 'not-a-uuid' })
    expect(result.success).toBe(false)
  })

  it('fails with null mediaId', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, mediaId: null })
    expect(result.success).toBe(false)
  })

  it('fails with missing mediaId', () => {
    const result = createPortfolioProjectSchema.safeParse({ title: 'Test', category: 'Portraits', description: 'Desc' })
    expect(result.success).toBe(false)
  })

  it('fails with extra fields', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, extra: 'field' })
    expect(result.success).toBe(false)
  })

  it('fails with title too long', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, title: 'a'.repeat(256) })
    expect(result.success).toBe(false)
  })

  it('fails with description too long', () => {
    const result = createPortfolioProjectSchema.safeParse({ ...validData, description: 'a'.repeat(3001) })
    expect(result.success).toBe(false)
  })
})

describe('updatePortfolioProjectSchema', () => {
  it('passes with partial data', () => {
    const result = updatePortfolioProjectSchema.safeParse({ title: 'Updated Title' })
    expect(result.success).toBe(true)
    expect(result.data.title).toBe('Updated Title')
  })

  it('passes with multiple fields', () => {
    const result = updatePortfolioProjectSchema.safeParse({
      title: 'New Title',
      published: true,
      featured: false,
    })
    expect(result.success).toBe(true)
  })

  it('passes with valid mediaId', () => {
    const result = updatePortfolioProjectSchema.safeParse({ mediaId: '550e8400-e29b-41d4-a716-446655440000' })
    expect(result.success).toBe(true)
    expect(result.data.mediaId).toBe('550e8400-e29b-41d4-a716-446655440000')
  })

  it('fails with empty object', () => {
    const result = updatePortfolioProjectSchema.safeParse({})
    expect(result.success).toBe(false)
    expect(result.error.issues[0].message).toBe('At least one field must be provided for update.')
  })

  it('fails with invalid mediaId', () => {
    const result = updatePortfolioProjectSchema.safeParse({ mediaId: 'not-uuid' })
    expect(result.success).toBe(false)
  })

  it('fails with null mediaId', () => {
    const result = updatePortfolioProjectSchema.safeParse({ mediaId: null })
    expect(result.success).toBe(false)
  })

  it('fails with extra fields', () => {
    const result = updatePortfolioProjectSchema.safeParse({ title: 'Test', extra: 'field' })
    expect(result.success).toBe(false)
  })
})

describe('updatePortfolioPublishedSchema', () => {
  it('passes with published true', () => {
    const result = updatePortfolioPublishedSchema.safeParse({ published: true })
    expect(result.success).toBe(true)
    expect(result.data.published).toBe(true)
  })

  it('passes with published false', () => {
    const result = updatePortfolioPublishedSchema.safeParse({ published: false })
    expect(result.success).toBe(true)
    expect(result.data.published).toBe(false)
  })

  it('fails with non-boolean', () => {
    const result = updatePortfolioPublishedSchema.safeParse({ published: 'true' })
    expect(result.success).toBe(false)
  })

  it('fails with missing field', () => {
    const result = updatePortfolioPublishedSchema.safeParse({})
    expect(result.success).toBe(false)
  })

  it('fails with extra fields', () => {
    const result = updatePortfolioPublishedSchema.safeParse({ published: true, extra: 'field' })
    expect(result.success).toBe(false)
  })
})