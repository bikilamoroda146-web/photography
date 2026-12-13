// Shared app instance for integration tests
import { createApp } from '../../src/app.js'

let _sharedApp = null

export async function getSharedApp() {
  if (!_sharedApp) {
    _sharedApp = createApp()
  }
  return _sharedApp
}

export function createTestApp(testRoutes) {
  return createApp(testRoutes)
}

export function resetSharedApp() {
  _sharedApp = null
}