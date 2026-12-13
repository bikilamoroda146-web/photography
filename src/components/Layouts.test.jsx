import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Navbar, Footer, PublicLayout, DashboardLayout } from './Layouts.jsx'
import { useAuth } from '../contexts/AuthContext'

vi.mock('../contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../hooks/usePublicData', () => ({
  usePublicServices: () => ({ services: [], error: null }),
  usePublicSettings: () => ({ settings: { showServices: true, showPortfolio: true, contactEmail: '', location: '' } }),
}))

vi.mock('../hooks/useCustomerAvatar', () => ({
  useCustomerAvatar: () => ({ src: null }),
}))

function renderNavbar(user = null, loading = false, error = null) {
  useAuth.mockReturnValue({ user, loading, logout: vi.fn(), error })
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Navbar />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Navbar', () => {
  describe('Guest (unauthenticated)', () => {
    it('shows Sign In link', () => {
      renderNavbar(null)
      expect(screen.getByText('Sign In')).toBeInTheDocument()
    })

    it('shows Sign Up link', () => {
      renderNavbar(null)
      expect(screen.getByText('Sign Up')).toBeInTheDocument()
    })

    it('shows Studio Admin link', () => {
      renderNavbar(null)
      expect(screen.getByText('Studio Admin')).toBeInTheDocument()
    })

    it('does not show Admin Dashboard link', () => {
      renderNavbar(null)
      expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument()
    })

    it('does not show customer profile avatar', () => {
      renderNavbar(null)
      expect(screen.queryByAltText('Customer profile')).not.toBeInTheDocument()
    })

    it('does not show Sign Out button', () => {
      renderNavbar(null)
      expect(screen.queryByText('Sign Out')).not.toBeInTheDocument()
    })
  })

  describe('Customer user', () => {
    it('shows customer profile avatar', () => {
      renderNavbar({ id: '1', email: 'customer@test.com', name: 'Test Customer', role: 'customer' })
      // CustomerAvatar renders fallback with first letter of name when no image
      expect(screen.getByText('C')).toBeInTheDocument()
    })

    it('shows Sign Out button', () => {
      renderNavbar({ id: '1', email: 'customer@test.com', name: 'Test Customer', role: 'customer' })
      expect(screen.getByText('Sign Out')).toBeInTheDocument()
    })

    it('does not show Admin Dashboard link', () => {
      renderNavbar({ id: '1', email: 'customer@test.com', name: 'Test Customer', role: 'customer' })
      expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument()
    })

    it('does not show Sign In link', () => {
      renderNavbar({ id: '1', email: 'customer@test.com', name: 'Test Customer', role: 'customer' })
      expect(screen.queryByText('Sign In')).not.toBeInTheDocument()
    })

    it('does not show Sign Up link', () => {
      renderNavbar({ id: '1', email: 'customer@test.com', name: 'Test Customer', role: 'customer' })
      expect(screen.queryByText('Sign Up')).not.toBeInTheDocument()
    })

    it('does not show Studio Admin link', () => {
      renderNavbar({ id: '1', email: 'customer@test.com', name: 'Test Customer', role: 'customer' })
      expect(screen.queryByText('Studio Admin')).not.toBeInTheDocument()
    })
  })

  describe('Admin user', () => {
    it('shows Admin Dashboard link', () => {
      renderNavbar({ id: '1', email: 'admin@test.com', name: 'Admin User', role: 'admin' })
      expect(screen.getByText('Admin Dashboard')).toBeInTheDocument()
    })

    it('shows Sign Out button', () => {
      renderNavbar({ id: '1', email: 'admin@test.com', name: 'Admin User', role: 'admin' })
      expect(screen.getByText('Sign Out')).toBeInTheDocument()
    })

    it('does not show customer profile avatar', () => {
      renderNavbar({ id: '1', email: 'admin@test.com', name: 'Admin User', role: 'admin' })
      expect(screen.queryByAltText('Customer profile')).not.toBeInTheDocument()
    })

    it('does not show Sign In link', () => {
      renderNavbar({ id: '1', email: 'admin@test.com', name: 'Admin User', role: 'admin' })
      expect(screen.queryByText('Sign In')).not.toBeInTheDocument()
    })

    it('does not show Sign Up link', () => {
      renderNavbar({ id: '1', email: 'admin@test.com', name: 'Admin User', role: 'admin' })
      expect(screen.queryByText('Sign Up')).not.toBeInTheDocument()
    })

    it('does not show Studio Admin link', () => {
      renderNavbar({ id: '1', email: 'admin@test.com', name: 'Admin User', role: 'admin' })
      expect(screen.queryByText('Studio Admin')).not.toBeInTheDocument()
    })
  })

  describe('Loading state', () => {
    it('shows unauthenticated state while loading (user is null)', () => {
      renderNavbar(null, true)
      expect(screen.getByText('Sign In')).toBeInTheDocument()
      expect(screen.getByText('Sign Up')).toBeInTheDocument()
      expect(screen.getByText('Studio Admin')).toBeInTheDocument()
    })
  })
})