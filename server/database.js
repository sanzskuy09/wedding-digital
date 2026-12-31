import { createHash } from 'node:crypto'
import pg from 'pg'

const queries = {
  unlock: ['select public.wedding_unlock($1, $2, $3) as result', (i, hash) => [i.invite, i.code, hash]],
  guest: ['select public.wedding_guest($1, $2) as result', (i, hash) => [i.invite, hash]],
  rsvp: ['select public.wedding_save_rsvp($1, $2, $3, $4, $5) as result', (i, hash) => [i.invite, hash, i.attendance, i.guests, i.message]]
}

function createPool(connectionString) {
  const pool = connectionString && new pg.Pool({
    connectionString, max: 3, connectionTimeoutMillis: 5000, query_timeout: 8000, allowExitOnIdle: true
  })
  if (pool) pool.on('error', (error) => console.error('Database connection lost', error.message))
  return pool
}

const hash = (value) => createHash('sha256').update(value).digest('hex')

export function createInvitationRpc(connectionString) {
  const pool = createPool(connectionString)
  return async function rpc(action, input) {
    if (!pool) throw new Error('DATABASE_URL is not configured')
    const [sql, values] = queries[action]
    const { rows } = await pool.query(sql, values(input, hash(input.session)))
    return rows[0].result
  }
}

const adminQueries = {
  session: ['select true as result from public.wedding_admin_sessions where token_hash = $1 and credential_hash = $2 and expires_at > clock_timestamp()', i => [hash(i.session), hash(i.passwordHash)]],
  login: ['select public.wedding_admin_login($1, $2, $3) as result', i => [i.valid, hash(i.session), hash(i.passwordHash)]],
  logout: ['delete from public.wedding_admin_sessions where token_hash = $1', i => [hash(i.session)]],
  dashboard: ['select public.wedding_admin_dashboard() as result', () => []],
  'guest-create': ['select public.wedding_admin_create_guest($1,$2,$3,$4,$5,$6) as result', i => [i.id, i.name, i.quota, i.groupId, i.allowDuplicate, hash(i.code)]],
  'guest-update': ['select public.wedding_admin_update_guest($1,$2,$3,$4,$5) as result', i => [i.id, i.name, i.quota, i.groupId, i.allowDuplicate]],
  'guest-active': ['update public.wedding_invitations set active = $2 where id = $1 returning true as result', i => [i.id, i.active]],
  'guest-delete': ['select public.wedding_admin_delete_guest($1) as result', i => [i.id]],
  'guest-sent': ['update public.wedding_invitations set sent = $2 where id = $1 returning true as result', i => [i.id, i.sent]],
  'guest-code': ['select public.wedding_admin_new_code($1,$2,$3) as result', i => [i.id, i.codeRevision, hash(i.code)]],
  'guest-rsvp': ['select public.wedding_admin_save_rsvp($1,$2,$3,$4) as result', i => [i.id, i.attendance, i.guests, i.revision]],
  'group-create': ["insert into public.wedding_groups (name) values ($1) on conflict do nothing returning jsonb_build_object('id', id, 'name', name) as result", i => [i.name]],
  'group-update': ['select public.wedding_admin_rename_group($1,$2) as result', i => [i.id, i.name]],
  deadline: ['update public.wedding_settings set rsvp_deadline = $1 returning true as result', i => [i.rsvpDeadline]]
}

export function createAdminRpc(connectionString) {
  const pool = createPool(connectionString)
  return async function rpc(action, input = {}) {
    if (!pool) throw new Error('DATABASE_URL is not configured')
    const [sql, values] = adminQueries[action]
    const { rows } = await pool.query(sql, values(input))
    return rows[0]?.result
  }
}
