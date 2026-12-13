import { apiClient, ApiError } from './apiClient.js'

// Customer booking endpoints
export async function createBooking(data) {
  const response = await apiClient.post('/api/customer/bookings', data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to create booking', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function listCustomerBookings() {
  const response = await apiClient.get('/api/customer/bookings')
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to list bookings', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function getCustomerBooking(bookingId) {
  const response = await apiClient.get(`/api/customer/bookings/${bookingId}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Booking not found', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function cancelCustomerBooking(bookingId) {
  const response = await apiClient.put(`/api/customer/bookings/${bookingId}/cancel`, {})
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to cancel booking', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updateCustomerBookingDetails(bookingId, data) {
  const response = await apiClient.put(`/api/customer/bookings/${bookingId}/details`, data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update booking details', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

// Admin booking endpoints
export async function listAdminBookings() {
  const response = await apiClient.get('/api/admin/bookings')
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to list bookings', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function getAdminBooking(bookingId) {
  const response = await apiClient.get(`/api/admin/bookings/${bookingId}`)
  if (!response.ok) {
    throw new ApiError(response.message || 'Booking not found', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updateAdminBookingStatus(bookingId, status) {
  const response = await apiClient.put(`/api/admin/bookings/${bookingId}/status`, { status })
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update booking status', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}

export async function updateAdminBookingDetails(bookingId, data) {
  const response = await apiClient.put(`/api/admin/bookings/${bookingId}/details`, data)
  if (!response.ok) {
    throw new ApiError(response.message || 'Failed to update booking details', {
      status: response.status,
      code: response.error,
    })
  }
  return response
}
