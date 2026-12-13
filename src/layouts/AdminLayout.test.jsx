import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import AdminLayout from './AdminLayout.jsx'

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin' }, loading: false, error: null, logout: vi.fn() }),
}))

describe('AdminLayout navigation', () => {
  it('shows Manage Portfolio alongside the existing photo routes', () => {
    render(<MemoryRouter initialEntries={['/admin']}><AdminLayout /></MemoryRouter>)

    expect(screen.getByRole('link', { name: 'Photo Gallery' })).toHaveAttribute('href', '/admin/photos')
    expect(screen.getByRole('link', { name: 'Upload Photos' })).toHaveAttribute('href', '/admin/upload')
    expect(screen.getByRole('link', { name: 'Manage Portfolio' })).toHaveAttribute('href', '/admin/portfolio')
  })
})
