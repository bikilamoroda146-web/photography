import { useEffect, useState, useCallback } from 'react'
import {
  getAdminPortfolioProjects,
  createPortfolioProject as apiCreatePortfolioProject,
  updatePortfolioProject as apiUpdatePortfolioProject,
  updatePortfolioPublishedStatus,
  updateBulkPortfolioPublished,
  deletePortfolioProject as apiDeletePortfolioProject,
  uploadPortfolioImage,
} from '../services/portfolioApiService'

export function useAdminPortfolio() {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchProjects = useCallback(async () => {
    try {
      setLoading(true)
      const response = await getAdminPortfolioProjects()
      setProjects(response.projects || [])
      setError('')
    } catch (loadError) {
      setError(loadError.message || 'Portfolio projects could not be loaded.')
      setProjects([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchProjects()
  }, [fetchProjects])

  const createProject = async (data) => {
    const response = await apiCreatePortfolioProject(data)
    const newProject = response.project
    setProjects((prev) => [newProject, ...prev])
    return newProject
  }

  const updateProject = async (projectId, data) => {
    const response = await apiUpdatePortfolioProject(projectId, data)
    const updatedProject = response.project
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updatedProject : p)))
    return updatedProject
  }

  const deleteProject = async (projectId) => {
    await apiDeletePortfolioProject(projectId)
    setProjects((prev) => prev.filter((p) => p.id !== projectId))
  }

  const setPublished = async (projectId, published) => {
    const response = await updatePortfolioPublishedStatus(projectId, published)
    const updatedProject = response.project
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updatedProject : p)))
    return updatedProject
  }

  const bulkSetPublished = async (published) => {
    const response = await updateBulkPortfolioPublished(published)
    await fetchProjects()
    return response
  }

  const uploadImage = async (file) => {
    const response = await uploadPortfolioImage(file)
    return response.media
  }

  const refetch = fetchProjects

  return { projects, loading, error, createProject, updateProject, deleteProject, setPublished, bulkSetPublished, uploadImage, refetch }
}