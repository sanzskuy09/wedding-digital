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
  assert.match(new URL(url).pathname, /_test$/, 'Test menghapus isi database; gunakan database *_test')
  admin = new pg.Client({ connectionString: url })
  await admin.connect()
  await admin.query('drop schema public cascade; create schema public')
  await admin.query(await readFile(new URL('../db/postgres.sql', import.meta.url), 'utf8'))
  rpc = createInvitationRpc(url)
})
after(() => admin?.end())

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
    name: 'Aziz & Partner', quota: 2, rsvp: { attendance: 'no', guests: 0, message: 'Maaf' }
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
