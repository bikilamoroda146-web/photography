import { Pool } from 'pg'

export async function verifyTestDatabase() {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('NODE_ENV must be "test" (got: ' + (process.env.NODE_ENV ?? 'undefined') + ')')
  }

  const dbUrl = process.env.DATABASE_URL
  if (!dbUrl || typeof dbUrl !== 'string') {
    throw new Error('DATABASE_URL is not set')
  }

  let url
  try {
    url = new URL(dbUrl)
  } catch {
    throw new Error('DATABASE_URL is not a valid URL')
  }

  const hostname = url.hostname
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error('DATABASE_URL host must be localhost or 127.0.0.1 (got: ' + hostname + ')')
  }

  const dbName = url.pathname.replace('/', '')
  if (dbName !== 'sami_photography_test') {
    throw new Error('DATABASE_URL path must be /sami_photography_test (got: /' + dbName + ')')
  }

  const pool = new Pool({ connectionString: dbUrl })
  let client
  try {
    client = await pool.connect()
    const result = await client.query('SELECT current_database()')
    const actualDb = result.rows[0]?.current_database
    if (actualDb !== 'sami_photography_test') {
      throw new Error('Connected to database "' + actualDb + '", expected "sami_photography_test"')
    }
  } finally {
    if (client) client.release()
    await pool.end()
  }

  console.log('[preflight] Verified test database: sami_photography_test on ' + hostname)
}