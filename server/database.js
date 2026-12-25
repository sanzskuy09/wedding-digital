import { createHash } from 'node:crypto'
import pg from 'pg'

const queries = {
  unlock: ['select public.wedding_unlock($1, $2, $3) as result', (i, hash) => [i.invite, i.code, hash]],
  guest: ['select public.wedding_guest($1, $2) as result', (i, hash) => [i.invite, hash]],
  rsvp: ['select public.wedding_save_rsvp($1, $2, $3, $4, $5) as result', (i, hash) => [i.invite, hash, i.attendance, i.guests, i.message]]
}

export function createInvitationRpc(connectionString) {
  // Tanpa connection string, pg diam-diam mencoba Postgres di localhost:5432.
  const pool = connectionString && new pg.Pool({
    connectionString, max: 3, connectionTimeoutMillis: 5000, query_timeout: 8000, allowExitOnIdle: true
  })
  // Tanpa listener, koneksi idle yang putus mematikan proses.
  if (pool) pool.on('error', (error) => console.error('Database connection lost', error.message))

  return async function rpc(action, input) {
    if (!pool) throw new Error('DATABASE_URL is not configured')
    const [sql, values] = queries[action]
    const hash = createHash('sha256').update(input.session).digest('hex')
    const { rows } = await pool.query(sql, values(input, hash))
    return rows[0].result
  }
}
