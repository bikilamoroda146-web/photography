import { useEffect, useState, useCallback } from 'react'
import {
  listAdminBookings,
  getAdminBooking,
  updateAdminBookingStatus,
  updateAdminBookingDetails,
} from '../services/bookingApiService'

export function useAdminBookings() {
  const [bookings, setBookings] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const fetchBookings = useCallback(async () => {
    try {
      setLoading(true)
      const response = await listAdminBookings()
      setBookings(response.bookings || [])
      setError('')
    } catch (loadError) {
      setError(loadError.message || 'Bookings could not be loaded.')
      setBookings([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchBookings()
  }, [fetchBookings])

  const updateStatus = async (bookingId, status) => {
    const response = await updateAdminBookingStatus(bookingId, status)
    const updatedBooking = response.booking
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updatedBooking : b)))
    return updatedBooking
  }

  const updateDetails = async (bookingId, data) => {
    const response = await updateAdminBookingDetails(bookingId, data)
    const updatedBooking = response.booking
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updatedBooking : b)))
    return updatedBooking
  }

  const getBooking = async (bookingId) => {
    const response = await getAdminBooking(bookingId)
    return response.booking
  }

  const refetch = fetchBookings

  return { bookings, loading, error, updateStatus, updateDetails, getBooking, refetch }
}