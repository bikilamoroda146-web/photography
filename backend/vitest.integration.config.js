import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      enabled: false,
    },
    testTimeout: 180000,
    hookTimeout: 300000,
    teardownTimeout: 10000,
    setupFiles: ['./tests/integration/setup.js'],
    isolate: true,
    maxWorkers: 1,
    pool: 'forks',
    forceExit: true,
    passWithNoTests: true,
  },
  resolve: {
    alias: { '@': resolve(__dirname, 'src') },
  },
})