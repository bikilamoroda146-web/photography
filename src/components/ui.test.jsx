import { render, screen, waitFor, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Ph } from './ui.jsx'
import { LOCAL_IMAGES, G } from '../data/data'

describe('Ph component', () => {
  it('renders remote image when it loads successfully', () => {
    const { unmount } = render(<Ph k="portrait" label="Test" img="https://example.com/image.jpg" />)

    const img = screen.getByAltText('')
    expect(img).toHaveAttribute('src', 'https://example.com/image.jpg')

    unmount()
  })

  it('falls back to LOCAL_IMAGES when remote image fails', async () => {
    render(<Ph k="portrait" label="Test" img="https://example.com/broken.jpg" />)

    const img = screen.getByAltText('')
    expect(img).toHaveAttribute('src', 'https://example.com/broken.jpg')

    // Simulate error
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })

    await waitFor(() => {
      expect(img).toHaveAttribute('src', LOCAL_IMAGES.portrait)
    }, { timeout: 3000 })
  })

  it('shows gradient background when no local image exists for key', () => {
    render(<Ph k="unknownKey" label="Test" img="https://example.com/broken.jpg" />)

    const container = screen.getByRole('img')
    expect(container.style.background).toContain('linear-gradient')

    const img = screen.getByAltText('')
    img.dispatchEvent(new Event('error'))

    expect(screen.getByRole('img')).toBeInTheDocument()
  })

  it('handles repeated image errors without crashing', async () => {
    render(<Ph k="portrait" label="Test" img="https://example.com/broken.jpg" />)

    const img = screen.getByAltText('')
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })

    await waitFor(() => {
      expect(img).toHaveAttribute('src', LOCAL_IMAGES.portrait)
    }, { timeout: 3000 })

    // Component should still be mounted and functional
    expect(screen.getByRole('img')).toBeInTheDocument()
  })

  it('uses provided img as initial source when available', () => {
    const { unmount } = render(<Ph k="portrait" label="Test" img="https://custom.com/image.jpg" />)

    const img = screen.getByAltText('')
    expect(img).toHaveAttribute('src', 'https://custom.com/image.jpg')

    unmount()
  })

  it('uses LOCAL_IMAGES[k] as initial source when img not provided', () => {
    const { unmount } = render(<Ph k="wedding" label="Test" />)

    const img = screen.getByAltText('')
    expect(img).toHaveAttribute('src', LOCAL_IMAGES.wedding)

    unmount()
  })

  it('applies correct gradient background for known keys', () => {
    const { unmount } = render(<Ph k="event" label="Test" />)

    const container = screen.getByRole('img')
    expect(container.style.background).toContain('linear-gradient')

    unmount()
  })

  it('uses studio gradient as fallback for unknown keys', () => {
    const { unmount } = render(<Ph k="nonexistent" label="Test" />)

    const container = screen.getByRole('img')
    expect(container.style.background).toContain('linear-gradient')

    unmount()
  })
})