import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { AdminPortfolio } from './AdminPages.jsx'

if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function close() { this.open = false }
}

const mockUseAdminPortfolio = vi.fn()
const mockBulkSetPublished = vi.fn()

vi.mock('../../hooks/useAdminPortfolio', () => ({
  useAdminPortfolio: (...args) => mockUseAdminPortfolio(...args),
}))

vi.mock('../../hooks/useAdminCustomers', () => ({
  useAdminCustomers: vi.fn(() => ({ customers: [], total: 0, loading: false, error: '' })),
}))

vi.mock('../../hooks/useAdminBookings', () => ({
  useAdminBookings: vi.fn(() => ({ bookings: [], loading: false, error: '' })),
}))

vi.mock('../../hooks/useAdminServices', () => ({
  useAdminServices: vi.fn(() => ({ services: [], loading: false, error: '' })),
}))

vi.mock('../../hooks/usePhotoLibrary', () => ({
  usePhotoLibrary: vi.fn(() => ({ photos: [], loading: false, error: '' })),
}))

vi.mock('../../services/inquiryService', () => ({
  getInquiries: vi.fn(() => []),
  updateInquiryStatus: vi.fn(),
  INQUIRY_STATUSES: [],
}))

const mixedProjects = [
  { id: 'photo-1', title: 'Published One', category: 'Portraits', description: 'Desc 1', published: true, featured: false, imageRef: 'portrait', imageUrl: '', mediaId: 'media-1' },
  { id: 'photo-2', title: 'Draft One', category: 'Weddings', description: 'Desc 2', published: false, featured: false, imageRef: 'wedding', imageUrl: '', mediaId: 'media-2' },
  { id: 'photo-3', title: 'Draft Two', category: 'Events', description: 'Desc 3', published: false, featured: true, imageRef: 'event', imageUrl: '', mediaId: 'media-3' },
]

function installHookMock(projects) {
  mockUseAdminPortfolio.mockReturnValue({
    projects,
    error: '',
    loading: false,
    createProject: vi.fn(),
    updateProject: vi.fn(),
    deleteProject: vi.fn(),
    setPublished: vi.fn(),
    bulkSetPublished: mockBulkSetPublished,
    uploadImage: vi.fn(),
  })
}

function renderPortfolio() {
  return render(<MemoryRouter><AdminPortfolio /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockBulkSetPublished.mockReset()
})

describe('AdminPortfolio bulk publish controls', () => {
  it('shows total, published, and unpublished counts with both actions enabled', () => {
    installHookMock(mixedProjects)
    renderPortfolio()

    const counts = screen.getByRole('status')
    expect(counts.textContent).toContain('Total projects: 3')
    expect(counts.textContent).toContain('Published: 1')
    expect(counts.textContent).toContain('Unpublished: 2')
    expect(screen.getByRole('button', { name: 'Publish All' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Unpublish All' })).not.toBeDisabled()
  })

  it('disables both bulk actions for an empty portfolio', () => {
    installHookMock([])
    renderPortfolio()

    const counts = screen.getByRole('status')
    expect(counts.textContent).toContain('Total projects: 0')
    expect(screen.getByRole('button', { name: 'Publish All' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Unpublish All' })).toBeDisabled()
  })

  it('disables Publish All when nothing is unpublished', () => {
    installHookMock([mixedProjects[0]])
    renderPortfolio()

    expect(screen.getByRole('button', { name: 'Publish All' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Unpublish All' })).not.toBeDisabled()
  })

  it('asks for confirmation before publishing all and reports the updated count', async () => {
    installHookMock(mixedProjects)
    mockBulkSetPublished.mockResolvedValue({ ok: true, updated: 2, published: true })
    renderPortfolio()

    fireEvent.click(screen.getByRole('button', { name: 'Publish All' }))

    expect(screen.getByText(/Are you sure you want to publish all eligible portfolio projects\?/)).toBeInTheDocument()
    expect(mockBulkSetPublished).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Publish all' }))

    await waitFor(() => expect(mockBulkSetPublished).toHaveBeenCalledWith(true))
    await waitFor(() => expect(screen.getByText('Published 2 projects.')).toBeInTheDocument())
  })

  it('asks for confirmation before unpublishing all and reports the updated count', async () => {
    installHookMock(mixedProjects)
    mockBulkSetPublished.mockResolvedValue({ ok: true, updated: 1, published: false })
    renderPortfolio()

    fireEvent.click(screen.getByRole('button', { name: 'Unpublish All' }))

    expect(screen.getByText(/Are you sure you want to unpublish all published portfolio projects\?/)).toBeInTheDocument()
    expect(mockBulkSetPublished).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Unpublish all' }))

    await waitFor(() => expect(mockBulkSetPublished).toHaveBeenCalledWith(false))
    await waitFor(() => expect(screen.getByText('Unpublished 1 project.')).toBeInTheDocument())
  })

  it('prevents duplicate bulk submissions while processing', async () => {
    installHookMock(mixedProjects)
    let resolveBulk
    mockBulkSetPublished.mockReturnValue(new Promise((resolve) => { resolveBulk = resolve }))
    renderPortfolio()

    fireEvent.click(screen.getByRole('button', { name: 'Publish All' }))
    const confirmButton = screen.getByRole('button', { name: 'Publish all' })
    fireEvent.click(confirmButton)
    fireEvent.click(confirmButton)

    expect(mockBulkSetPublished).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Publishing/ })).toBeDisabled()

    resolveBulk({ ok: true, updated: 2, published: true })
    await waitFor(() => expect(screen.getByText('Published 2 projects.')).toBeInTheDocument())
    expect(mockBulkSetPublished).toHaveBeenCalledTimes(1)
  })

  it('shows an error message when the bulk request fails', async () => {
    installHookMock(mixedProjects)
    mockBulkSetPublished.mockRejectedValue(new Error('Forbidden'))
    renderPortfolio()

    fireEvent.click(screen.getByRole('button', { name: 'Publish All' }))
    fireEvent.click(screen.getByRole('button', { name: 'Publish all' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Forbidden'))
  })
})
