import { apiClient } from './apiClient.js'

export async function getSettings() {
  return apiClient.get('/api/customer/settings')
}

export async function updateSettings({ emailNotifications, smsNotifications }) {
  return apiClient.put('/api/customer/settings', { emailNotifications, smsNotifications })
}
