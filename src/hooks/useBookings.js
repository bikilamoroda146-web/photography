import { useEffect, useState, useCallback } from 'react'
import {
  listCustomerBookings,
  createBooking as apiCreateBooking,
  getCustomerBooking,
  cancelCustomerBooking,
  updateCustomerBookingDetails,
} from '../services/bookingApiService'

export default function useBookings(email) {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchBookings = useCallback(async () => {
    if (!email) {
      setBookings([])
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      const response = await listCustomerBookings()
      setBookings(response.bookings || [])
      setError('')
    } catch (loadError) {
      setError(loadError.message || 'Bookings could not be loaded.')
      setBookings([])
    } finally {
      setLoading(false)
    }
  }, [email])

  useEffect(() => {
    fetchBookings()
  }, [fetchBookings])

  const createBooking = async (data) => {
    const response = await apiCreateBooking(data)
    const newBooking = response.booking
    setBookings((prev) => [newBooking, ...prev])
    return newBooking
  }

  const cancelBooking = async (bookingId) => {
    const response = await cancelCustomerBooking(bookingId)
    const updatedBooking = response.booking
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updatedBooking : b)))
    return updatedBooking
  }

  const updateBookingDetails = async (bookingId, data) => {
    const response = await updateCustomerBookingDetails(bookingId, data)
    const updatedBooking = response.booking
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? updatedBooking : b)))
    return updatedBooking
  }

  const refetch = fetchBookings

  return { bookings, loading, error, createBooking, cancelBooking, updateBookingDetails, refetch }
}
