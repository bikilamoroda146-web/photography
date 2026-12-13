import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { AdminCustomers, AdminOverview } from './AdminPages.jsx'

const mockUseAdminCustomers = vi.fn()
const mockUseAdminBookings = vi.fn()
const mockUseAdminServices = vi.fn()
const mockUsePhotoLibrary = vi.fn()

vi.mock('../../hooks/useAdminCustomers', () => ({
  useAdminCustomers: (...args) => mockUseAdminCustomers(...args),
}))

vi.mock('../../hooks/useAdminBookings', () => ({
  useAdminBookings: (...args) => mockUseAdminBookings(...args),
}))

vi.mock('../../hooks/useAdminServices', () => ({
  useAdminServices: (...args) => mockUseAdminServices(...args),
}))

vi.mock('../../hooks/usePhotoLibrary', () => ({
  usePhotoLibrary: (...args) => mockUsePhotoLibrary(...args),
}))

vi.mock('../../services/inquiryService', () => ({
  getInquiries: vi.fn(() => []),
  updateInquiryStatus: vi.fn(),
  INQUIRY_STATUSES: [],
}))

const alice = {
  id: 'u1',
  name: 'Alice Anders',
  email: 'alice@example.com',
  phone: '555-0101',
  bookingCount: 2,
  mostRecentBookingAt: '2026-12-01T10:00:00.000Z',
  recentBookings: [
    {
      id: 'b1',
      reference: 'SAMI-1',
      serviceName: 'Portrait Session',
      preferredDate: '2026-12-20',
      submittedAt: '2026-12-01T10:00:00.000Z',
      status: 'Confirmed',
    },
  ],
}

const bob = {
  id: 'u2',
  name: null,
  email: 'bob@example.com',
  phone: '',
  bookingCount: 0,
  mostRecentBookingAt: null,
  recentBookings: [],
}

let hookCalls
let hookBehavior

function installHookMock() {
  hookCalls = []
  hookBehavior = { loading: false, error: '', dataset: [alice, bob], totalOverride: null }
  mockUseAdminCustomers.mockImplementation(({ search = '', sort = 'name', page = 1, limit = 25 } = {}) => {
    hookCalls.push({ search, sort, page, limit })
    if (hookBehavior.totalOverride !== null && limit === 1) {
      return { customers: [], total: hookBehavior.totalOverride, page, limit, loading: false, error: '' }
    }
    if (hookBehavior.loading) {
      return { customers: [], total: 0, page, limit, loading: true, error: '' }
    }
    const term = search.trim().toLowerCase()
    let items = hookBehavior.dataset.filter((customer) => !term
      || `${customer.name || ''} ${customer.email} ${customer.phone}`.toLowerCase().includes(term))
    items = [...items].sort((a, b) => {
      if (sort === 'recent') return (b.mostRecentBookingAt || '').localeCompare(a.mostRecentBookingAt || '')
      if (sort === 'bookings') return b.bookingCount - a.bookingCount
      return (a.name || a.email).localeCompare(b.name || b.email)
    })
    const total = items.length
    return {
      customers: items.slice((page - 1) * limit, page * limit),
      total,
      page,
      limit,
      loading: false,
      error: hookBehavior.error,
    }
  })
}

function renderCustomers() {
  return render(<MemoryRouter><AdminCustomers /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  installHookMock()
  mockUseAdminBookings.mockReturnValue({ bookings: [], error: '', loading: false })
  mockUseAdminServices.mockReturnValue({ services: [], error: '', loading: false })
  mockUsePhotoLibrary.mockReturnValue({ photos: [], error: '', loading: false })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AdminCustomers', () => {
  it('displays customers from the API and falls back to email when name is null', async () => {
    renderCustomers()

    expect(await screen.findAllByText('Alice Anders')).not.toHaveLength(0)
    expect(screen.getAllByText('bob@example.com')).not.toHaveLength(0)
    expect(screen.getByText('2 customers')).toBeInTheDocument()
  })

  it('searches through the hook and resets to the first page', async () => {
    renderCustomers()
    await screen.findAllByText('Alice Anders')

    fireEvent.change(screen.getByPlaceholderText('Search name, email or phone'), { target: { value: 'alice' } })

    await waitFor(() => expect(screen.queryAllByText('bob@example.com')).toHaveLength(0))
    expect(hookCalls.at(-1)).toEqual(expect.objectContaining({ search: 'alice', page: 1, sort: 'name', limit: 25 }))
  })

  it('sorts through the hook', async () => {
    renderCustomers()
    await screen.findAllByText('Alice Anders')

    fireEvent.change(screen.getByLabelText('Sort customer list'), { target: { value: 'bookings' } })

    await waitFor(() => expect(hookCalls.at(-1)).toEqual(expect.objectContaining({ sort: 'bookings', page: 1 })))
  })

  it('shows a loading state', () => {
    hookBehavior.loading = true
    renderCustomers()

    expect(screen.getByText(/Loading customers/)).toBeInTheDocument()
  })

  it('shows an empty state when there are no customers', () => {
    hookBehavior.dataset = []
    renderCustomers()

    expect(screen.getByText('No customer records yet')).toBeInTheDocument()
  })

  it('shows an error state when the hook reports an error', () => {
    hookBehavior.error = 'Unable to load customers.'
    renderCustomers()

    expect(screen.getByText('Unable to load customers.')).toBeInTheDocument()
  })

  it('shows recent bookings in the customer detail panel', async () => {
    renderCustomers()
    await screen.findAllByText('Alice Anders')

    fireEvent.click(screen.getAllByText('Details')[0])

    expect(await screen.findByText('Latest bookings (up to five)')).toBeInTheDocument()
    expect(screen.getByText(/SAMI-1/)).toBeInTheDocument()
    expect(screen.getByText(/Portrait Session/)).toBeInTheDocument()
    const link = screen.getByText('View booking')
    expect(link).toHaveAttribute('href', '/admin/bookings/b1')
  })

  it('paginates through the hook', async () => {
    hookBehavior.dataset = Array.from({ length: 30 }, (_, index) => ({
      id: `u${index + 1}`,
      name: `Customer ${String(index + 1).padStart(2, '0')}`,
      email: `customer${index + 1}@example.com`,
      phone: '',
      bookingCount: 0,
      mostRecentBookingAt: null,
      recentBookings: [],
    }))
    renderCustomers()

    expect(await screen.findByText('30 customers')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    expect(screen.getByText('Previous')).toBeDisabled()

    fireEvent.click(screen.getByText('Next'))

    await waitFor(() => expect(screen.getByText('Page 2 of 2')).toBeInTheDocument())
    expect(hookCalls.at(-1)).toEqual(expect.objectContaining({ page: 2, limit: 25 }))
    expect(screen.getByText('Next')).toBeDisabled()
  })
})

describe('AdminOverview customer count', () => {
  it('uses the total from the customers API', async () => {
    hookBehavior.totalOverride = 42
    render(<MemoryRouter><AdminOverview /></MemoryRouter>)

    const label = await screen.findByText('Customers')
    expect(label.closest('div').textContent).toContain('42')
    expect(hookCalls.some((call) => call.limit === 1)).toBe(true)
  })
})
