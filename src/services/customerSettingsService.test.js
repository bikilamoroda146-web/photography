import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  getSettings,
  updateSettings,
} from './customerSettingsService.js'
import { apiClient } from './apiClient.js'

beforeEach(() => {
  apiClient.invalidateCsrfToken()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getSettings', () => {
  it('GETs from /api/customer/settings', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue({
      ok: true,
      settings: { emailNotifications: true, smsNotifications: false },
    })

    const response = await getSettings()

    expect(getSpy).toHaveBeenCalledWith('/api/customer/settings')
    expect(response.ok).toBe(true)
    expect(response.settings.emailNotifications).toBe(true)
    expect(response.settings.smsNotifications).toBe(false)
  })

  it('throws on 401 for unauthenticated', async () => {
    const err = Object.assign(new Error('Unauthorized'), { status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' })
    vi.spyOn(apiClient, 'get').mockRejectedValue(err)

    await expect(getSettings()).rejects.toThrow()
  })
})

describe('updateSettings', () => {
  it('PUTs to /api/customer/settings with preferences', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      settings: { emailNotifications: false, smsNotifications: true },
    })

    const response = await updateSettings({ emailNotifications: false, smsNotifications: true })

    expect(putSpy).toHaveBeenCalledWith('/api/customer/settings', {
      emailNotifications: false,
      smsNotifications: true,
    })
    expect(response.ok).toBe(true)
  })

  it('updates only emailNotifications', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue({
      ok: true,
      settings: { emailNotifications: false, smsNotifications: false },
    })

    const response = await updateSettings({ emailNotifications: false })

    expect(putSpy).toHaveBeenCalledWith('/api/customer/settings', {
      emailNotifications: false,
      smsNotifications: undefined,
    })
    expect(response.ok).toBe(true)
  })

  it('throws on 400 for invalid boolean values', async () => {
    const err = Object.assign(new Error('Bad Request'), { status: 400, code: 'REQUEST_FAILED', message: 'Bad Request' })
    vi.spyOn(apiClient, 'put').mockRejectedValue(err)

    await expect(updateSettings({ emailNotifications: 'not-a-boolean' })).rejects.toThrow()
  })
})
