import { useEffect, useState } from 'react'
import { DEMO_DATA_CHANGED } from '../services/demoStorage'
import { usePhotoLibrary } from './usePhotoLibrary'
import { getAdminSettings } from '../services/adminSettingsService'
import { getPublicServices } from '../services/serviceApiService'
import { getPublicPortfolioProjects } from '../services/portfolioApiService'

const PORTFOLIO_IMAGE_KEY_MAP = {
  'Portraits Together': 'portrait',
  'A Community Gathering': 'event',
  'Wedding Portrait': 'wedding',
  'Worship Service': 'worship',
}

const CATEGORY_TO_IMAGE_KEY = {
  Portraits: 'portrait',
  Events: 'event',
  Weddings: 'wedding',
  'Product Photography': 'product',
  Landscapes: 'landscape',
  Nature: 'landscape',
  Commercial: 'product',
  'Graphic Design': 'graphic',
  'Other Projects': 'studio',
}

function getPortfolioImageKey(project) {
  if (PORTFOLIO_IMAGE_KEY_MAP[project.title]) {
    return PORTFOLIO_IMAGE_KEY_MAP[project.title]
  }
  return CATEGORY_TO_IMAGE_KEY[project.category] || 'studio'
}

function getServiceImageKey(name) {
  const serviceName = String(name || '')
  if (/portrait/i.test(serviceName)) return 'portrait'
  if (/wedding/i.test(serviceName)) return 'wedding'
  if (/event/i.test(serviceName)) return 'event'
  if (/\bcommercial\b|\bproduct\b/i.test(serviceName)) return 'product'
  return 'studio'
}

async function loadServices() {
  const response = await getPublicServices()
  return response.services || []
}

export function usePublicServices() {
  const [services, setServices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    async function load() {
      try {
        setLoading(true)
        const loadedServices = await loadServices()
        if (mounted) {
          setServices(loadedServices)
          setError('')
        }
      } catch (loadError) {
        if (mounted) {
          setError(loadError.message || 'Services could not be loaded.')
          setServices([])
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    window.addEventListener(DEMO_DATA_CHANGED, load)
    window.addEventListener('storage', load)
    return () => {
      mounted = false
      window.removeEventListener(DEMO_DATA_CHANGED, load)
      window.removeEventListener('storage', load)
    }
  }, [])

  const transformedServices = services.map((service) => ({
    name: service.name,
    text: service.description,
    k: getServiceImageKey(service.name),
    img: service.imageUrl || '',
    id: service.id,
    imageMediaId: service.imageMediaId || null,
    imageUrl: service.imageUrl || null,
  }))

  return { services: transformedServices, loading, error }
}

export function usePublicProjects(publishedOnly = true) {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    async function load() {
      try {
        setLoading(true)
        const response = await getPublicPortfolioProjects()
        if (mounted) {
          const backendProjects = response.projects || []
          const transformedProjects = backendProjects.map((project) => {
            const imageKey = getPortfolioImageKey(project)
            return {
              id: project.id,
              title: project.title,
              cat: project.category,
              k: imageKey,
              img: project.imageUrl || '',
              desc: project.description,
              published: project.published,
              featured: project.featured,
              ratio: 'aspect-[4/3]',
            }
          })
          setProjects(transformedProjects)
          setError('')
        }
      } catch (loadError) {
        if (mounted) {
          setError(loadError.message || 'Portfolio projects could not be loaded.')
          setProjects([])
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [publishedOnly])

  return { projects, loading, error }
}

export function usePublicSettings() {
  const [settings, setSettings] = useState({
    businessName: 'SAMI PHOTOGRAPHY & DIGITAL SERVICES',
    description: '',
    contactEmail: '',
    location: '',
    showPortfolio: true,
    showServices: true,
  })
  const [error, setError] = useState('')
  useEffect(() => {
    function refresh() {
      try {
        const stored = getAdminSettings()
        setSettings(stored)
        setError('')
      } catch (loadError) {
        setError(loadError.message || 'Website preferences could not be loaded.')
      }
    }
    refresh()
    window.addEventListener(DEMO_DATA_CHANGED, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(DEMO_DATA_CHANGED, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  return { settings, error }
}