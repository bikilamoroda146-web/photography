import { spawnSync } from 'child_process'
import { verifyTestDatabase } from '../tests/helpers/test-db-guard.js'

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.error('Usage: node --env-file=.env.test scripts/prisma-test-runner.js <prisma-args...>')
    process.exit(1)
  }

  try {
    await verifyTestDatabase()
  } catch (err) {
    console.error('[preflight] FAILED:', err.message)
    process.exit(1)
  }

  const prismaBin = 'node_modules/prisma/build/index.js'
  const result = spawnSync(process.execPath, [prismaBin, ...args], {
    stdio: 'inherit',
    env: process.env,
    windowsHide: true,
  })

  if (result.error) {
    console.error('[prisma] Spawn error:', result.error.message)
    process.exit(1)
  }
  if (result.signal) {
    console.error('[prisma] Terminated by signal:', result.signal)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error('[prisma] Exited with code:', result.status)
    process.exit(result.status)
  }
}

main()