import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { createInvitationRpc } from '../server/database.js'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL belum diisi'
const session = 'b'.repeat(64)
let admin, rpc

before(async () => {
  if (!url) return
  const target = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '::1', '[::1]'].includes(target.hostname) && target.pathname === '/wedding_test', 'Test hanya boleh mereset wedding_test lokal')
  admin = new pg.Client({ connectionString: url })
  await admin.connect()
  await resetSchema('db/postgres.sql')
  rpc = createInvitationRpc(url)
})
after(() => admin?.end())

async function resetSchema(...files) {
  await admin.query('drop schema public cascade; create schema public')
  for (const file of files) await admin.query(await readFile(new URL('../' + file, import.meta.url), 'utf8'))
}

async function issue() {
  const { rows: [row] } = await admin.query('select * from public.wedding_issue_invitation($1, $2)', ['Aziz & Partner', 2])
  return { invite: row.invite_link, code: row.access_code.replaceAll('-', '') }
}

test('tanpa DATABASE_URL rpc gagal, bukan memakai Postgres bawaan', async () => {
  await assert.rejects(createInvitationRpc(undefined)('guest', { invite: 'a', session }), /DATABASE_URL/)
})

test('Postgres mati memberi error dalam batas waktu', { timeout: 7000 }, async () => {
  await assert.rejects(createInvitationRpc('postgres://x:x@127.0.0.1:1/x')('guest', { invite: 'a', session }))
})

test('kode membuka undangan, kuota ditegakkan, dan RSVP bisa diperbarui', { skip }, async () => {
  const { invite, code } = await issue()
  assert.equal(await rpc('guest', { invite, session }), null)
  assert.deepEqual(await rpc('unlock', { invite, code: 'ZZZZZZZZZZZZ', session }), { status: 'denied' })
  assert.deepEqual(await rpc('unlock', { invite, code, session }), { status: 'ok' })
  assert.deepEqual(await rpc('rsvp', { invite, session, attendance: 'yes', guests: 3, message: '' }), { status: 'quota' })
  assert.deepEqual(await rpc('rsvp', { invite, session, attendance: 'yes', guests: 2, message: 'Hadir' }), { status: 'ok' })
  assert.deepEqual(await rpc('rsvp', { invite, session, attendance: 'no', guests: 0, message: 'Maaf' }), { status: 'ok' })
  assert.deepEqual(await rpc('guest', { invite, session }), {
    name: 'Aziz & Partner', quota: 2, rsvp: { attendance: 'no', guests: 0, message: 'Maaf' }, rsvpDeadline: null, rsvpClosed: false
  })
  const { rows } = await admin.query('select token_hash from public.wedding_sessions')
  assert.ok(rows.every((row) => row.token_hash !== session), 'Token sesi harus disimpan sebagai hash')
})

test('lima kode salah membatasi percobaan berikutnya', { skip }, async () => {
  const { invite, code } = await issue()
  for (let i = 0; i < 5; i++) await rpc('unlock', { invite, code: 'ZZZZZZZZZZZZ', session: 'c'.repeat(64) })
  assert.deepEqual(await rpc('unlock', { invite, code, session: 'c'.repeat(64) }), { status: 'limited' })
})

test('rpc pulih setelah koneksi idle diputus server', { skip }, async () => {
  const { invite } = await issue()
  await rpc('guest', { invite, session })
  await admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()')
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(await rpc('guest', { invite, session }), null)
})

test('TC-04 batas RSVP berlaku mulai tengah malam WIB setelah tanggal batas', { skip }, async () => {
  const { rows } = await admin.query(`
    select public.wedding_rsvp_closed('2027-01-31', '2027-01-31 23:59:59.999+07') as before,
      public.wedding_rsvp_closed('2027-01-31', '2027-02-01 00:00:00+07') as at,
      public.wedding_rsvp_closed(null, '2027-02-01 00:00:00+07') as unlimited
  `)
  assert.deepEqual(rows[0], { before: false, at: true, unlimited: false })
})

const oldSchema = 'tests/fixtures/postgres-1.sql'
const migration = 'db/admin-tamu-rsvp.sql'
const freshSchema = 'db/postgres.sql'

async function schemaSnapshot() {
  const queries = [
    `select table_name, column_name, data_type, column_default, is_nullable from information_schema.columns where table_schema = 'public' order by table_name, column_name`,
    `select c.conrelid::regclass::text as rel, c.conname, pg_get_constraintdef(c.oid) as definition from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'public' order by 1, 2`,
    `select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2`,
    `select p.proname, pg_get_functiondef(p.oid) as definition from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1`
  ]
  const result = []
  for (const query of queries) result.push((await admin.query(query)).rows)
  return result
}

async function withGuest() {
  await admin.query('delete from public.wedding_sessions')
  const guest = await issue()
  assert.deepEqual(await rpc('unlock', { ...guest, session }), { status: 'ok' })
  return guest
}

function save(guest, attendance = 'yes', guests = 2, message = 'Hadir') {
  return rpc('rsvp', { ...guest, session, attendance, guests, message })
}

test('TC-01 migrasi mempertahankan data lama dan sesi', { skip }, async t => {
  t.after(() => resetSchema(freshSchema))
  await resetSchema(oldSchema)
  const guest = await withGuest()
  await admin.query(`insert into public.rsvps (id, invitation_id, name, attendance, guests, message) select gen_random_uuid(), id, name, 'yes', 3, 'lama' from public.wedding_invitations where link = $1`, [guest.invite])
  await admin.query(`insert into public.rsvps (id, name, attendance, guests) values (gen_random_uuid(), 'Lama', 'no', 0)`)
  const before = []
  for (const table of ['wedding_invitations', 'rsvps', 'wedding_sessions']) before.push((await admin.query(`select * from public.${table} order by 1`)).rows)
  await admin.query(await readFile(new URL('../' + migration, import.meta.url), 'utf8'))
  const after = []
  for (const table of ['wedding_invitations', 'rsvps', 'wedding_sessions']) after.push((await admin.query(`select * from public.${table} order by 1`)).rows)
  for (let i = 0; i < before.length; i++) for (let j = 0; j < before[i].length; j++) for (const key of Object.keys(before[i][j])) assert.deepEqual(after[i][j][key], before[i][j][key])
  assert.deepEqual([after[0][0].group_id, after[0][0].sent, after[0][0].code_revision], [null, false, 1])
  for (const row of after[1]) assert.deepEqual([row.filled_by_admin, row.revision, row.updated_at], [false, 1, null])
  assert.equal((await admin.query('select count(*)::int as n from public.wedding_settings')).rows[0].n, 1)
  assert.equal((await rpc('guest', { ...guest, session })).name, 'Aziz & Partner')
})

test('TC-02 migrasi dan skema baru identik', { skip }, async t => {
  t.after(() => resetSchema(freshSchema))
  await resetSchema(oldSchema, migration)
  await admin.query(await readFile(new URL('../db/delete-inactive-guest.sql', import.meta.url), 'utf8'))
  const migrated = await schemaSnapshot()
  await resetSchema(freshSchema)
  assert.deepEqual(await schemaSnapshot(), migrated)
})

test('hapus hanya tamu nonaktif beserta RSVP dan sesi', { skip }, async () => {
  const guest = await withGuest()
  await save(guest)
  const { rows: [row] } = await admin.query('select id from public.wedding_invitations where link = $1', [guest.invite])
  const remove = async () => (await admin.query('select public.wedding_admin_delete_guest($1) as result', [row.id])).rows[0].result
  assert.equal((await remove()).status, 'active')
  await admin.query('update public.wedding_invitations set active = false where id = $1', [row.id])
  assert.equal((await remove()).status, 'ok')
  assert.equal((await remove()).status, 'missing')
  assert.equal((await admin.query('select count(*)::int as n from public.rsvps where invitation_id = $1', [row.id])).rows[0].n, 0)
  assert.equal((await admin.query('select count(*)::int as n from public.wedding_sessions where invitation_id = $1', [row.id])).rows[0].n, 0)
})

test('TC-03 migrasi kedua gagal tanpa mengubah data atau skema', { skip }, async t => {
  t.after(() => resetSchema(freshSchema))
  await resetSchema(oldSchema, migration)
  const guest = await withGuest()
  await save(guest)
  const before = await schemaSnapshot()
  const data = (await admin.query('select * from public.rsvps')).rows
  await assert.rejects(admin.query(await readFile(new URL('../' + migration, import.meta.url), 'utf8')))
  await admin.query('rollback')
  assert.deepEqual(await schemaSnapshot(), before)
  assert.deepEqual((await admin.query('select * from public.rsvps')).rows, data)
})

test('TC-05, TC-06 dan TC-09 batas mendahului kuota dan dapat dikosongkan', { skip }, async () => {
  const guest = await withGuest()
  assert.deepEqual(await save(guest), { status: 'ok' })
  await admin.query(`update public.wedding_settings set rsvp_deadline = (clock_timestamp() at time zone 'Asia/Jakarta')::date - 1`)
  assert.deepEqual(await save(guest, 'yes', 3), { status: 'closed' })
  const details = await rpc('guest', { ...guest, session })
  assert.equal(details.rsvpClosed, true)
  assert.deepEqual(details.rsvp, { attendance: 'yes', guests: 2, message: 'Hadir' })
  await admin.query('update public.wedding_settings set rsvp_deadline = null')
  assert.deepEqual(await save(guest, 'no', 0, 'Maaf'), { status: 'ok' })
})

test('TC-07 dan TC-08 simpanan tamu mengganti penanda admin dan menaikkan revisi', { skip }, async () => {
  const guest = await withGuest()
  await save(guest)
  await admin.query('update public.rsvps set filled_by_admin = true where invitation_id = (select id from public.wedding_invitations where link = $1)', [guest.invite])
  await save(guest)
  await save(guest)
  let { rows } = await admin.query('select * from public.rsvps where invitation_id = (select id from public.wedding_invitations where link = $1)', [guest.invite])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].filled_by_admin, false)
  assert.equal(rows[0].revision, 3)
  assert.ok(rows[0].updated_at)
  await save(guest, 'no', 0, 'Maaf')
  await save(guest, 'yes', 2, 'Hadir')
  ;({ rows } = await admin.query('select attendance, guests, message from public.rsvps where invitation_id = (select id from public.wedding_invitations where link = $1)', [guest.invite]))
  assert.deepEqual(rows, [{ attendance: 'yes', guests: 2, message: 'Hadir' }])
})

test('TC-93 simpanan tepat sebelum dan pada batas WIB', { skip }, async () => {
  const guest = await withGuest()
  await admin.query('begin')
  try {
    await admin.query(`alter function public.wedding_rsvp_closed(date, timestamptz) rename to wedding_rsvp_closed_asli`)
    await admin.query(`create function public.wedding_rsvp_closed(date, timestamptz) returns boolean language sql as $$ select public.wedding_rsvp_closed_asli($1, current_setting('uji.jam')::timestamptz) $$`)
    await admin.query(`update public.wedding_settings set rsvp_deadline = '2027-01-31'`)
    await admin.query(`set local uji.jam = '2027-01-31 23:59:59.999+07'`)
    const hash = (await admin.query('select token_hash from public.wedding_sessions where invitation_id = (select id from public.wedding_invitations where link = $1)', [guest.invite])).rows[0].token_hash
    assert.deepEqual((await admin.query(`select public.wedding_save_rsvp($1,$2,'yes',2,'pertama') as result`, [guest.invite, hash])).rows[0].result, { status: 'ok' })
    await admin.query(`set local uji.jam = '2027-02-01 00:00:00+07'`)
    assert.deepEqual((await admin.query(`select public.wedding_save_rsvp($1,$2,'no',0,'kedua') as result`, [guest.invite, hash])).rows[0].result, { status: 'closed' })
    assert.equal((await admin.query(`select message from public.rsvps where invitation_id = (select id from public.wedding_invitations where link = $1)`, [guest.invite])).rows[0].message, 'pertama')
  } finally { await admin.query('rollback') }
})

test('TC-94 jam diperiksa setelah menunggu kunci undangan dan pengaturan', { skip, timeout: 30000 }, async t => {
  t.after(() => resetSchema(freshSchema))
  const guest = await withGuest()
  const hash = (await admin.query('select token_hash from public.wedding_sessions where invitation_id = (select id from public.wedding_invitations where link = $1)', [guest.invite])).rows[0].token_hash
  const holder = new pg.Client({ connectionString: url })
  const worker = new pg.Client({ connectionString: url, application_name: 'uji-tc94' })
  await holder.connect()
  await worker.connect()
  t.after(async () => { await holder.end(); await worker.end() })
  await admin.query(`alter function public.wedding_rsvp_closed(date, timestamptz) rename to wedding_rsvp_closed_asli`)
  for (const [table, late] of [['wedding_invitations', true], ['wedding_settings', true], ['wedding_settings', false]]) {
    await admin.query('drop function if exists public.wedding_rsvp_closed(date, timestamptz)')
    await admin.query(`update public.wedding_settings set rsvp_deadline = (clock_timestamp() at time zone 'Asia/Jakarta')::date`)
    const { rows: [{ offset, boundary }] } = await admin.query(`select ((rsvp_deadline + 1)::timestamp at time zone 'Asia/Jakarta') - clock_timestamp() - interval '3 seconds' as offset, clock_timestamp() + interval '3 seconds' as boundary from public.wedding_settings`)
    await admin.query(`create function public.wedding_rsvp_closed(date, timestamptz) returns boolean language sql as $$ select public.wedding_rsvp_closed_asli($1, $2 + interval '${offset.days || 0} days ${offset.hours || 0} hours ${offset.minutes || 0} minutes ${offset.seconds || 0} seconds ${offset.milliseconds || 0} milliseconds') $$`)
    await holder.query('begin')
    await holder.query(`select * from public.${table} for update`)
    const pending = worker.query(`select public.wedding_save_rsvp($1,$2,'yes',2,$3) as result`, [guest.invite, hash, table])
    let waiting = false
    for (let i = 0; i < 100 && !waiting; i++) {
      await new Promise(resolve => setTimeout(resolve, 10))
      waiting = (await admin.query(`select exists(select from pg_stat_activity where application_name = 'uji-tc94' and wait_event_type = 'Lock') as waiting`)).rows[0].waiting
    }
    assert.equal(waiting, true)
    assert.equal((await admin.query('select clock_timestamp() < $1 as before', [boundary])).rows[0].before, true)
    if (late) await admin.query(`select pg_sleep_until($1::timestamptz + interval '100 milliseconds')`, [boundary])
    await holder.query('commit')
    assert.deepEqual((await pending).rows[0].result, { status: late ? 'closed' : 'ok' })
    const saved = (await admin.query('select message from public.rsvps where invitation_id = (select id from public.wedding_invitations where link = $1)', [guest.invite])).rows
    if (late) assert.equal(saved.length, 0)
    else assert.equal(saved[0].message, table)
  }
})

const passwordHash = 'hash-password-contoh'
const adminToken = 'd'.repeat(64)
const code1 = 'AB12CD34EF56'
const code2 = '123456ABCDEF'
let adminRpc
async function setupAdmin() {
  await resetSchema(freshSchema)
  const { createAdminRpc } = await import('../server/database.js')
  adminRpc = createAdminRpc(url)
}
async function makeAdminGuest(name = 'Budi', quota = 2, extra = {}) {
  const { randomUUID } = await import('node:crypto')
  const input = { id: randomUUID(), name, quota, groupId: null, allowDuplicate: false, code: code1, ...extra }
  return { input, result: await adminRpc('guest-create', input) }
}

test('TC-15 sampai TC-18 pembatasan masuk dan pemulihan', { skip }, async () => {
  await setupAdmin()
  const input = { session: adminToken, passwordHash }
  for (let i = 0; i < 5; i++) assert.equal((await adminRpc('login', { ...input, session: String(i).repeat(64), valid: false })).status, 'denied')
  const before = (await admin.query('select admin_retry_after from public.wedding_settings')).rows[0].admin_retry_after
  assert.equal((await adminRpc('login', { ...input, valid: true })).status, 'limited')
  assert.deepEqual((await admin.query('select admin_retry_after from public.wedding_settings')).rows[0].admin_retry_after, before)
  await admin.query(`update public.wedding_settings set admin_retry_after = clock_timestamp() - interval '1 second'`)
  assert.equal((await adminRpc('login', { ...input, valid: true })).status, 'ok')
  assert.equal((await admin.query('select admin_failed_attempts from public.wedding_settings')).rows[0].admin_failed_attempts, 0)
  for (let i = 0; i < 4; i++) await adminRpc('login', { ...input, valid: false })
  await adminRpc('login', { ...input, valid: true, session: 'e'.repeat(64) })
  await adminRpc('login', { ...input, valid: false })
  assert.equal((await adminRpc('login', { ...input, valid: true, session: 'f'.repeat(64) })).status, 'ok')
})

test('TC-19 enam percobaan bersamaan dibatasi dan sesi lama tetap sah', { skip }, async () => {
  await setupAdmin()
  await adminRpc('login', { valid: true, session: adminToken, passwordHash })
  const attempts = await Promise.all(Array.from({ length: 6 }, (_, i) => adminRpc('login', { valid: false, session: String(i).repeat(64), passwordHash })))
  assert.deepEqual(attempts.map(x => x.status).sort(), ['denied', 'denied', 'denied', 'denied', 'denied', 'limited'])
  assert.equal((await adminRpc('login', { valid: true, session: 'a'.repeat(64), passwordHash })).status, 'limited')
  assert.equal(await adminRpc('session', { session: adminToken, passwordHash }), true)
})

test('TC-20 sampai TC-22 sesi disimpan sebagai hash, kedaluwarsa, keluar dan ganti password', { skip }, async () => {
  await setupAdmin()
  await adminRpc('login', { valid: true, session: adminToken, passwordHash })
  let row = (await admin.query(`select *, extract(epoch from expires_at - clock_timestamp()) as ttl from public.wedding_admin_sessions`)).rows[0]
  assert.ok(Number(row.ttl) > 86340 && Number(row.ttl) <= 86400)
  assert.notEqual(row.token_hash, adminToken)
  assert.notEqual(row.credential_hash, passwordHash)
  assert.equal(await adminRpc('session', { session: adminToken, passwordHash: 'lain' }), undefined)
  await adminRpc('login', { valid: true, session: 'e'.repeat(64), passwordHash })
  await adminRpc('logout', { session: adminToken })
  assert.equal(await adminRpc('session', { session: adminToken, passwordHash }), undefined)
  assert.equal(await adminRpc('session', { session: 'e'.repeat(64), passwordHash }), true)
  await admin.query(`update public.wedding_admin_sessions set expires_at = clock_timestamp() - interval '1 second'`)
  assert.equal(await adminRpc('session', { session: 'e'.repeat(64), passwordHash }), undefined)
  await adminRpc('login', { valid: true, session: 'a'.repeat(64), passwordHash })
  await adminRpc('login', { valid: true, session: 'f'.repeat(64), passwordHash: 'baru' })
  assert.equal(await adminRpc('session', { session: 'a'.repeat(64), passwordHash }), undefined)
  assert.equal((await admin.query('select count(*)::int as n from public.wedding_admin_sessions')).rows[0].n, 1)
})

test('TC-23 sampai TC-25 identitas, nama ganda, kelompok dan kode undangan baru', { skip }, async () => {
  await setupAdmin()
  const first = await makeAdminGuest()
  assert.equal(first.result.status, 'ok')
  assert.equal((await makeAdminGuest('budi')).result.status, 'duplicate')
  assert.equal((await adminRpc('guest-active', { id: first.input.id, active: false })), true)
  const second = await makeAdminGuest('budi')
  assert.equal(second.result.status, 'duplicate')
  const created = await adminRpc('guest-create', { ...second.input, allowDuplicate: true })
  assert.equal(created.status, 'ok')
  assert.equal((await adminRpc('guest-create', second.input)).status, 'exists')
  const { randomUUID } = await import('node:crypto')
  assert.equal((await makeAdminGuest('Lain', 2, { groupId: randomUUID() })).result.status, 'group_missing')
  assert.equal((await admin.query('select count(*)::int as n from public.wedding_invitations')).rows[0].n, 2)
  const row = (await admin.query('select active, sent, code_revision from public.wedding_invitations where id = $1', [second.input.id])).rows[0]
  assert.deepEqual(row, { active: true, sent: false, code_revision: 1 })
  assert.equal((await rpc('unlock', { invite: created.guest.link, code: code1, session })).status, 'ok')
})

test('TC-26 sampai TC-29 perubahan tamu melindungi kuota, data lama, sesi dan nama', { skip }, async () => {
  await setupAdmin()
  const first = await makeAdminGuest('Budi', 3)
  const invite = first.result.guest.link
  await rpc('unlock', { invite, code: code1, session })
  await rpc('rsvp', { invite, session, attendance: 'yes', guests: 3, message: 'Halo' })
  const update = { ...first.input, name: 'Baru', quota: 2 }
  for (const active of [true, false]) {
    await adminRpc('guest-active', { id: first.input.id, active })
    assert.equal((await adminRpc('guest-update', update)).status, 'quota')
    assert.equal((await admin.query('select name from public.wedding_invitations where id = $1', [first.input.id])).rows[0].name, 'Budi')
  }
  await admin.query('update public.wedding_invitations set quota = 2, active = true where id = $1', [first.input.id])
  assert.equal((await adminRpc('guest-update', { ...update, quota: 2 })).status, 'ok')
  assert.equal((await adminRpc('guest-update', { ...update, quota: 1 })).status, 'quota')
  assert.equal((await adminRpc('guest-update', { ...update, quota: 3 })).status, 'ok')
  assert.equal((await rpc('guest', { invite, session })).name, 'Baru')
  await makeAdminGuest('budi')
  assert.equal((await adminRpc('guest-update', { ...update, name: 'BUDI', quota: 3 })).status, 'duplicate')
  await adminRpc('guest-update', { ...update, name: 'Akhir', quota: 3 })
  assert.equal((await rpc('guest', { invite, session })).name, 'Akhir')
  assert.equal((await rpc('guest', { invite, session })).rsvp.guests, 3)
})

test('TC-30 kuota dan RSVP bersamaan tidak melanggar kuota', { skip }, async () => {
  await setupAdmin()
  for (const first of ['rsvp', 'quota']) {
    const guest = await makeAdminGuest(`Tamu ${first}`, 3)
    const invite = guest.result.guest.link
    const token = first === 'rsvp' ? '1'.repeat(64) : '2'.repeat(64)
    await rpc('unlock', { invite, code: code1, session: token })
    const result = await Promise.all([
      adminRpc('guest-update', { ...guest.input, quota: 2 }),
      rpc('rsvp', { invite, session: token, attendance: 'yes', guests: 3, message: '' })
    ])
    assert.equal(result.filter(x => x.status === 'ok').length, 1)
  }
})

test('TC-31, TC-32 dan TC-95 rotasi kode menghapus pembatasan serta menolak revisi lama', { skip }, async () => {
  await setupAdmin()
  for (const failures of [3, 5]) {
    const guest = await makeAdminGuest(`Tamu ${failures}`)
    const invite = guest.result.guest.link
    await rpc('unlock', { invite, code: code1, session })
    await rpc('rsvp', { invite, session, attendance: 'yes', guests: 2, message: 'Tetap' })
    await adminRpc('guest-sent', { id: guest.input.id, sent: true })
    for (let i = 0; i < failures; i++) await rpc('unlock', { invite, code: 'ZZZZZZZZZZZZ', session: 'c'.repeat(64) })
    const before = (await admin.query('select failed_attempts, retry_after from public.wedding_invitations where id = $1', [guest.input.id])).rows[0]
    assert.equal(before.failed_attempts, failures === 5 ? 0 : 3)
    assert.equal(!!before.retry_after, failures === 5)
    const results = await Promise.all([
      adminRpc('guest-code', { id: guest.input.id, codeRevision: 1, code: code2 }),
      adminRpc('guest-code', { id: guest.input.id, codeRevision: 1, code: '987654ABCDEF' })
    ])
    assert.deepEqual(results.map(x => x.status).sort(), ['conflict', 'ok'])
    assert.equal((await adminRpc('guest-code', { id: guest.input.id, codeRevision: 1, code: code1 })).status, 'conflict')
    let row = (await admin.query('select failed_attempts, retry_after, sent, code_revision, link from public.wedding_invitations where id = $1', [guest.input.id])).rows[0]
    assert.deepEqual(row, { failed_attempts: 0, retry_after: null, sent: false, code_revision: 2, link: invite })
    assert.equal(await rpc('guest', { invite, session }), null)
    assert.equal((await rpc('unlock', { invite, code: code1, session: 'c'.repeat(64) })).status, 'denied')
    assert.equal((await admin.query('select message from public.rsvps where invitation_id = $1', [guest.input.id])).rows[0].message, 'Tetap')
    const winning = results[0].status === 'ok' ? code2 : '987654ABCDEF'
    assert.equal((await rpc('unlock', { invite, code: winning, session: 'c'.repeat(64) })).status, 'ok')
    assert.equal((await adminRpc('guest-code', { id: guest.input.id, codeRevision: 2, code: code2 === winning ? 'FEDCBA654321' : code2 })).status, 'ok')
    assert.equal(await rpc('guest', { invite, session: 'c'.repeat(64) }), null)
    row = (await admin.query('select code_revision from public.wedding_invitations where id = $1', [guest.input.id])).rows[0]
    assert.equal(row.code_revision, 3)
    await admin.query('delete from public.wedding_sessions')
  }
})

test('TC-33 dan TC-34 undangan nonaktif dan penggantian kode menolak sesi lama', { skip }, async () => {
  await setupAdmin()
  const guest = await makeAdminGuest()
  const invite = guest.result.guest.link
  await rpc('unlock', { invite, code: code1, session })
  await rpc('rsvp', { invite, session, attendance: 'yes', guests: 2, message: '' })
  await adminRpc('guest-active', { id: guest.input.id, active: false })
  assert.equal((await rpc('rsvp', { invite, session, attendance: 'no', guests: 0, message: '' })).status, 'denied')
  assert.equal((await rpc('unlock', { invite, code: code1, session: 'c'.repeat(64) })).status, 'denied')
  await adminRpc('guest-active', { id: guest.input.id, active: true })
  assert.equal((await rpc('guest', { invite, session })).rsvp.guests, 2)
  assert.equal((await rpc('unlock', { invite, code: code1, session: 'd'.repeat(64) })).status, 'ok')
  await adminRpc('guest-active', { id: guest.input.id, active: false })
  assert.equal((await adminRpc('guest-code', { id: guest.input.id, codeRevision: 1, code: code2 })).status, 'ok')
  await adminRpc('guest-active', { id: guest.input.id, active: true })
  assert.equal(await rpc('guest', { invite, session }), null)
  assert.equal((await rpc('unlock', { invite, code: code2, session: 'c'.repeat(64) })).status, 'ok')
})

test('TC-35 sampai TC-37 RSVP admin menjaga ucapan dan revisi', { skip }, async () => {
  await setupAdmin()
  const guest = await makeAdminGuest()
  const invite = guest.result.guest.link
  await rpc('unlock', { invite, code: code1, session })
  await rpc('rsvp', { invite, session, attendance: 'yes', guests: 2, message: 'Selamat' })
  await adminRpc('deadline', { rsvpDeadline: '2000-01-01' })
  const input = { id: guest.input.id, attendance: 'yes', guests: 2, revision: 1 }
  assert.equal((await adminRpc('guest-rsvp', input)).status, 'ok')
  const conflict = await adminRpc('guest-rsvp', input)
  assert.equal(conflict.status, 'conflict')
  assert.equal(conflict.rsvp.message, 'Selamat')
  assert.equal(conflict.rsvp.attendance, 'yes')
  assert.equal(conflict.rsvp.guests, 2)
  assert.equal(conflict.rsvp.filledByAdmin, true)
  assert.equal((await adminRpc('guest-rsvp', { ...input, revision: null })).status, 'conflict')
  assert.equal((await adminRpc('guest-rsvp', { ...input, revision: conflict.rsvp.revision })).status, 'ok')
  assert.equal((await adminRpc('guest-rsvp', { ...input, revision: 3, attendance: 'yes', guests: 3 })).status, 'quota')
  await adminRpc('guest-active', { id: input.id, active: false })
  assert.equal((await adminRpc('guest-rsvp', { ...input, revision: 3 })).status, 'inactive')
  const { randomUUID } = await import('node:crypto')
  assert.equal((await adminRpc('guest-rsvp', { ...input, id: randomUUID() })).status, 'missing')
  const empty = await makeAdminGuest('Belum menjawab')
  assert.equal((await adminRpc('guest-rsvp', { id: empty.input.id, attendance: 'yes', guests: 2, revision: null })).status, 'ok')
  assert.deepEqual((await admin.query('select attendance, guests, message, filled_by_admin from public.rsvps where invitation_id = $1', [empty.input.id])).rows[0], { attendance: 'yes', guests: 2, message: '', filled_by_admin: true })
  const other = await makeAdminGuest('Lain')
  const saves = await Promise.all([adminRpc('guest-rsvp', { id: other.input.id, attendance: 'yes', guests: 1, revision: null }), adminRpc('guest-rsvp', { id: other.input.id, attendance: 'no', guests: 0, revision: null })])
  assert.deepEqual(saves.map(x => x.status).sort(), ['conflict', 'ok'])
  assert.equal((await admin.query('select message from public.rsvps where invitation_id = $1', [other.input.id])).rows[0].message, '')
})

test('TC-38 kelompok unik tanpa membedakan huruf dan dapat dipindahkan', { skip }, async () => {
  await setupAdmin()
  const group = await adminRpc('group-create', { name: 'Teman' })
  assert.equal(await adminRpc('group-create', { name: 'teman' }), undefined)
  assert.equal((await adminRpc('group-update', { id: group.id, name: 'TEMAN' })).status, 'ok')
  const other = await adminRpc('group-create', { name: 'Keluarga' })
  assert.equal((await adminRpc('group-update', { id: group.id, name: 'Keluarga' })).status, 'taken')
  const guest = await makeAdminGuest('Tamu', 2, { groupId: group.id })
  assert.equal((await adminRpc('guest-update', { ...guest.input, groupId: other.id })).status, 'ok')
  assert.equal((await admin.query('select group_id from public.wedding_invitations where id = $1', [guest.input.id])).rows[0].group_id, other.id)
  assert.equal((await adminRpc('guest-update', { ...guest.input, groupId: null })).status, 'ok')
  assert.equal((await admin.query('select group_id from public.wedding_invitations where id = $1', [guest.input.id])).rows[0].group_id, null)
})

test('TC-39 dashboard kosong dan ringkasan mengabaikan RSVP tanpa undangan', { skip }, async () => {
  await setupAdmin()
  let dashboard = await adminRpc('dashboard', {})
  assert.deepEqual(dashboard.summary, { active: 0, attending: 0, attendingPeople: 0, declined: 0, unanswered: 0, unsent: 0, inactive: 0 })
  assert.deepEqual(dashboard.guests, [])
  const guest = await makeAdminGuest()
  await adminRpc('guest-rsvp', { id: guest.input.id, attendance: 'yes', guests: 2, revision: null })
  await admin.query(`insert into public.rsvps (id, name, attendance, guests) values (gen_random_uuid(), 'Lama', 'no', 0)`)
  dashboard = await adminRpc('dashboard', {})
  assert.deepEqual(dashboard.summary, { active: 1, attending: 1, attendingPeople: 2, declined: 0, unanswered: 0, unsent: 1, inactive: 0 })
  assert.equal(dashboard.guests.length, 1)
  assert.match(dashboard.guests[0].rsvp.updatedAt, /Z$/)
  assert.doesNotMatch(JSON.stringify(dashboard), /code_hash|token_hash|retry_after|credential_hash/)
})

test('TC-39b perubahan batas yang mengunci pengaturan mendahului RSVP', { skip }, async () => {
  await setupAdmin()
  const guest = await makeAdminGuest()
  await rpc('unlock', { invite: guest.result.guest.link, code: code1, session })
  const holder = new pg.Client({ connectionString: url })
  await holder.connect()
  try {
    await holder.query('begin')
    await holder.query(`update public.wedding_settings set rsvp_deadline = current_date - 1`)
    const pending = rpc('rsvp', { invite: guest.result.guest.link, session, attendance: 'yes', guests: 2, message: '' })
    let waiting = false
    for (let i = 0; i < 100 && !waiting; i++) {
      await new Promise(resolve => setTimeout(resolve, 10))
      waiting = (await admin.query(`select exists(select from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like '%wedding_save_rsvp%') as waiting`)).rows[0].waiting
    }
    assert.equal(waiting, true)
    await holder.query('commit')
    assert.equal((await pending).status, 'closed')
  } finally { await holder.end() }
})

async function concurrentSql(firstSql, firstArgs, secondSql, secondArgs) {
  const first = new pg.Client({ connectionString: url })
  const second = new pg.Client({ connectionString: url, application_name: 'uji-admin-lock' })
  await first.connect()
  await second.connect()
  try {
    await first.query('begin')
    const initial = (await first.query(firstSql, firstArgs)).rows[0]?.result
    const pending = second.query(secondSql, secondArgs)
    let waiting = false
    for (let i = 0; i < 200 && !waiting; i++) {
      await new Promise(resolve => setTimeout(resolve, 10))
      waiting = (await admin.query(`select exists(select from pg_stat_activity where application_name = 'uji-admin-lock' and wait_event_type = 'Lock') as waiting`)).rows[0].waiting
    }
    assert.equal(waiting, true, 'permintaan kedua harus menunggu kunci')
    await first.query('commit')
    return [initial, (await pending).rows[0]?.result]
  } finally {
    await first.end()
    await second.end()
  }
}

test('TC-30 kedua urutan kunci kuota dan RSVP', { skip }, async () => {
  const { createHash } = await import('node:crypto')
  for (const first of ['quota', 'rsvp']) {
    await setupAdmin()
    const guest = await makeAdminGuest('Tamu', 3)
    const invite = guest.result.guest.link
    await rpc('unlock', { invite, code: code1, session })
    const hash = createHash('sha256').update(session).digest('hex')
    const quota = ['select public.wedding_admin_update_guest($1,$2,$3,$4,$5) as result', [guest.input.id, 'Tamu', 2, null, false]]
    const rsvp = ['select public.wedding_save_rsvp($1,$2,$3,$4,$5) as result', [invite, hash, 'yes', 3, '']]
    const result = first === 'quota' ? await concurrentSql(...quota, ...rsvp) : await concurrentSql(...rsvp, ...quota)
    assert.deepEqual(result.map(x => x.status), ['ok', 'quota'])
  }
})

test('TC-33 rotasi kode dan nonaktif mengalahkan RSVP yang menunggu kunci', { skip }, async () => {
  const { createHash } = await import('node:crypto')
  for (const action of ['code', 'active']) {
    await setupAdmin()
    const guest = await makeAdminGuest()
    const invite = guest.result.guest.link
    await rpc('unlock', { invite, code: code1, session })
    const hash = createHash('sha256').update(session).digest('hex')
    const first = action === 'code'
      ? ['select public.wedding_admin_new_code($1,$2,$3) as result', [guest.input.id, 1, createHash('sha256').update(code2).digest('hex')]]
      : ['update public.wedding_invitations set active = false where id = $1 returning true as result', [guest.input.id]]
    const result = await concurrentSql(...first, 'select public.wedding_save_rsvp($1,$2,$3,$4,$5) as result', [invite, hash, 'yes', 2, ''])
    assert.equal(result[1].status, 'denied')
  }
})

test('TC-36 RSVP bersamaan dengan revisi sama atau null ditolak setelah penguncian', { skip }, async () => {
  for (const revision of [null, 1]) {
    await setupAdmin()
    const guest = await makeAdminGuest()
    if (revision) await adminRpc('guest-rsvp', { id: guest.input.id, attendance: 'yes', guests: 1, revision: null })
    const sql = 'select public.wedding_admin_save_rsvp($1,$2,$3,$4) as result'
    const result = await concurrentSql(sql, [guest.input.id, 'yes', 2, revision], sql, [guest.input.id, 'no', 0, revision])
    assert.deepEqual(result.map(x => x.status), ['ok', 'conflict'])
    assert.equal(result[1].rsvp.guests, 2)
  }
})

test('TC-39 dashboard menghitung data AC-19 dan mengurutkan nama kembar', { skip }, async () => {
  await setupAdmin()
  const guests = []
  for (const [name, quota] of [['Budi', 3], ['budi', 3], ['Citra', 2], ['Dini', 1], ['Eka', 1]]) {
    guests.push(await makeAdminGuest(name, quota, { allowDuplicate: true }))
  }
  for (const [index, attendance, count] of [[0, 'yes', 3], [1, 'yes', 2], [2, 'no', 0], [4, 'yes', 1]]) {
    assert.equal((await adminRpc('guest-rsvp', { id: guests[index].input.id, attendance, guests: count, revision: null })).status, 'ok')
  }
  await adminRpc('guest-active', { id: guests[4].input.id, active: false })
  await admin.query(`insert into public.rsvps (id, name, attendance, guests) values (gen_random_uuid(), 'Tanpa undangan', 'yes', 1)`)
  const dashboard = await adminRpc('dashboard', {})
  assert.deepEqual(dashboard.summary, { active: 4, attending: 2, attendingPeople: 5, declined: 1, unanswered: 1, unsent: 4, inactive: 1 })
  assert.deepEqual(dashboard.guests.map(g => g.name), ['Budi', 'budi', 'Citra', 'Dini', 'Eka'])
})

test('TC-29 kapitalisasi nama kembar dan simpanan terakhir', { skip }, async () => {
  await setupAdmin()
  const first = await makeAdminGuest('Budi')
  await makeAdminGuest('budi', 2, { allowDuplicate: true })
  assert.equal((await adminRpc('guest-update', { ...first.input, name: 'BUDI' })).status, 'ok')
  await makeAdminGuest('Citra')
  assert.equal((await adminRpc('guest-update', { ...first.input, name: 'Citra' })).status, 'duplicate')
  assert.equal((await adminRpc('guest-update', { ...first.input, name: 'Satu' })).status, 'ok')
  assert.equal((await adminRpc('guest-update', { ...first.input, name: 'Dua' })).status, 'ok')
  assert.equal((await admin.query('select name from public.wedding_invitations where id = $1', [first.input.id])).rows[0].name, 'Dua')
})

test('TC-32 penggantian kode bersamaan menunggu kunci dan revisi lama ditolak', { skip }, async () => {
  await setupAdmin()
  const { createHash } = await import('node:crypto')
  const guest = await makeAdminGuest()
  const sql = 'select public.wedding_admin_new_code($1,$2,$3) as result'
  const hash = code => createHash('sha256').update(code).digest('hex')
  const result = await concurrentSql(sql, [guest.input.id, 1, hash(code2)], sql, [guest.input.id, 1, hash('FEDCBA654321')])
  assert.deepEqual(result.map(x => x.status), ['ok', 'conflict'])
  assert.equal((await adminRpc('guest-code', { id: guest.input.id, codeRevision: 1, code: code1 })).status, 'conflict')
  assert.equal((await rpc('unlock', { invite: guest.result.guest.link, code: code2, session })).status, 'ok')
})

test('TC-95 dua kode berurutan hanya kode kedua berlaku dan sesi pertama gugur', { skip }, async () => {
  await setupAdmin()
  const guest = await makeAdminGuest()
  const invite = guest.result.guest.link
  assert.equal((await adminRpc('guest-code', { id: guest.input.id, codeRevision: 1, code: code2 })).status, 'ok')
  assert.equal((await rpc('unlock', { invite, code: code2, session })).status, 'ok')
  assert.equal((await adminRpc('guest-code', { id: guest.input.id, codeRevision: 2, code: 'FEDCBA654321' })).status, 'ok')
  assert.equal(await rpc('guest', { invite, session }), null)
  assert.equal((await rpc('unlock', { invite, code: code1, session: 'c'.repeat(64) })).status, 'denied')
  assert.equal((await rpc('unlock', { invite, code: code2, session: 'c'.repeat(64) })).status, 'denied')
  assert.equal((await rpc('unlock', { invite, code: 'FEDCBA654321', session: 'c'.repeat(64) })).status, 'ok')
  assert.equal((await admin.query('select code_revision from public.wedding_invitations where id = $1', [guest.input.id])).rows[0].code_revision, 3)
})

test('TC-28 ubah nama mempertahankan tautan, hash, sesi, status dan RSVP', { skip }, async () => {
  await setupAdmin()
  const guest = await makeAdminGuest('Nama Awal')
  const invite = guest.result.guest.link
  await rpc('unlock', { invite, code: code1, session })
  await rpc('rsvp', { invite, session, attendance: 'yes', guests: 2, message: 'Pesan' })
  await adminRpc('guest-sent', { id: guest.input.id, sent: true })
  const before = (await admin.query(`select link, code_hash, active, sent, code_revision from public.wedding_invitations where id = $1`, [guest.input.id])).rows[0]
  const rsvpBefore = (await admin.query('select * from public.rsvps where invitation_id = $1', [guest.input.id])).rows
  const sessionsBefore = (await admin.query('select * from public.wedding_sessions where invitation_id = $1', [guest.input.id])).rows
  assert.equal((await adminRpc('guest-update', { ...guest.input, name: 'Nama Baru' })).status, 'ok')
  assert.deepEqual((await admin.query(`select link, code_hash, active, sent, code_revision from public.wedding_invitations where id = $1`, [guest.input.id])).rows[0], before)
  assert.deepEqual((await admin.query('select * from public.rsvps where invitation_id = $1', [guest.input.id])).rows, rsvpBefore)
  assert.deepEqual((await admin.query('select * from public.wedding_sessions where invitation_id = $1', [guest.input.id])).rows, sessionsBefore)
  assert.equal((await rpc('guest', { invite, session })).name, 'Nama Baru')
})
