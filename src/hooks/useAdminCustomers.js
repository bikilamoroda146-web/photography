import { useEffect, useState, useCallback, useRef } from 'react'
import { listAdminCustomers } from '../services/adminCustomerService'

export function useAdminCustomers({ search = '', sort = 'name', page = 1, limit = 25 } = {}) {
  const [customers, setCustomers] = useState([])
  const [total, setTotal] = useState(0)
  const [currentPage, setCurrentPage] = useState(page)
  const [currentLimit, setCurrentLimit] = useState(limit)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const latestRequestIdRef = useRef(0)

  const fetchCustomers = useCallback(async () => {
    const requestId = latestRequestIdRef.current + 1
    latestRequestIdRef.current = requestId
    const isLatestRequest = () => latestRequestIdRef.current === requestId
    try {
      setLoading(true)
      const response = await listAdminCustomers({ search, sort, page, limit })
      if (!isLatestRequest()) return
      setCustomers(response.customers || [])
      setTotal(response.total ?? 0)
      setCurrentPage(response.page ?? page)
      setCurrentLimit(response.limit ?? limit)
      setError('')
    } catch (loadError) {
      if (!isLatestRequest()) return
      setError(loadError.message || 'Customers could not be loaded.')
      setCustomers([])
      setTotal(0)
    } finally {
      if (isLatestRequest()) {
        setLoading(false)
      }
    }
  }, [search, sort, page, limit])

  useEffect(() => {
    fetchCustomers()
  }, [fetchCustomers])

  const refetch = fetchCustomers

  return { customers, total, page: currentPage, limit: currentLimit, loading, error, refetch }
}
