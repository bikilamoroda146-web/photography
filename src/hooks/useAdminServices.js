import { useEffect, useState, useCallback } from 'react'
import {
  getAdminServices,
  createService as apiCreateService,
  updateService as apiUpdateService,
  deleteService as apiDeleteService,
  updateServiceActiveStatus,
  uploadServiceImage,
} from '../services/serviceApiService'

function transformService(service) {
  return {
    ...service,
    imageMediaId: service.imageMediaId || null,
    imageUrl: service.imageUrl || null,
    imageRef: service.imageRef || 'studio',
  }
}

export function useAdminServices() {
  const [services, setServices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchServices = useCallback(async () => {
    try {
      setLoading(true)
      const response = await getAdminServices()
      const transformed = (response.services || []).map(transformService)
      setServices(transformed)
      setError('')
    } catch (loadError) {
      setError(loadError.message || 'Services could not be loaded.')
      setServices([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchServices()
  }, [fetchServices])

  const createService = async (data) => {
    const response = await apiCreateService(data)
    const newService = transformService(response.service)
    setServices((prev) => [...prev, newService].sort((a, b) => a.name.localeCompare(b.name)))
    return newService
  }

  const updateService = async (serviceId, data) => {
    const response = await apiUpdateService(serviceId, data)
    const updatedService = transformService(response.service)
    setServices((prev) => prev.map((s) => (s.id === serviceId ? updatedService : s)).sort((a, b) => a.name.localeCompare(b.name)))
    return updatedService
  }

  const deleteService = async (serviceId) => {
    const response = await apiDeleteService(serviceId)
    const updatedService = transformService(response.service)
    setServices((prev) => prev.map((s) => (s.id === serviceId ? updatedService : s)).sort((a, b) => a.name.localeCompare(b.name)))
    return updatedService
  }

  const setActive = async (serviceId, active) => {
    const response = await updateServiceActiveStatus(serviceId, active)
    const updatedService = transformService(response.service)
    setServices((prev) => prev.map((s) => (s.id === serviceId ? updatedService : s)).sort((a, b) => a.name.localeCompare(b.name)))
    return updatedService
  }

  const uploadImage = async (file) => {
    const response = await uploadServiceImage(file)
    return response.media
  }

  const refetch = fetchServices

  return { services, loading, error, createService, updateService, deleteService, setActive, uploadImage, refetch }
}