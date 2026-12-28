import test from 'node:test'
import assert from 'node:assert/strict'
import { createInvitationApi } from '../server/invitations.js'

const link = 'a'.repeat(32)
const token = 'b'.repeat(64)
const guest = { name: 'Aziz & Partner', quota: 2, rsvp: null }
const api = (rpc) => createInvitationApi({ rpc, makeToken: () => token })
const request = (route, { body, cookie, origin = 'https://undangan.example', query = {} } = {}) => ({
  method: body === undefined ? 'GET' : 'POST',
  headers: { host: 'undangan.example', origin, 'content-type': 'application/json', cookie },
  body,
  query: { ...query, route }
})

test('link lama atau link tanpa sesi tidak mengungkap isi maupun foto', async () => {
  const run = api(() => assert.fail('Request tanpa sesi tidak perlu membaca database'))
  assert.equal((await run(request('details', { query: { for: 'Aziz' } }))).status, 401)
  assert.equal((await run(request('details', { query: { invite: link } }))).status, 401)
  assert.equal((await run(request('photo', { query: { photo: 'couple' } }))).status, 401)
})

test('kode salah dan undangan nonaktif memberi respons yang sama tanpa mengatur cookie', async () => {
  const run = api(async () => ({ status: 'denied' }))
  const response = await run(request('unlock', { body: { invite: link, code: 'AB12-CD34-EF56' } }))
  assert.equal(response.status, 403)
  assert.equal(response.headers.get('Set-Cookie'), null)
  assert.equal((await run(request('unlock', { body: { invite: link, code: 'AB12-CD34-EF56' }, origin: 'https://lain.example' }))).status, 403)
})

test('kode benar memberi sesi HttpOnly, lalu detail berdasarkan daftar tamu', async () => {
  const called = []
  const run = api(async (name, args) => {
    called.push({ name, args })
    return name === 'unlock' ? { status: 'ok' } : guest
  })
  const unlock = await run(request('unlock', { body: { invite: link, code: 'ab12 cd34 ef56' } }))
  assert.equal(unlock.status, 200)
  assert.match(unlock.headers.get('Set-Cookie'), /^wedding_session=.*HttpOnly; Secure; SameSite=Lax/)
  assert.equal(called[0].args.code, 'AB12CD34EF56')
  assert.equal(called[0].args.session, token)
  const details = await run(request('details', { query: { invite: link }, cookie: `wedding_session=${token}` }))
  assert.equal(details.headers.get('Cache-Control'), 'private, no-store')
  const body = await details.json()
  assert.deepEqual(body.guest, guest)
  assert.ok(body.details.venue)
  assert.equal(called[1].args.invite, link)
})

test('RSVP menolak tanpa sesi atau di atas kuota, dan nama berasal dari undangan', async () => {
  const run = api(async (name, args) => {
    assert.equal(name, 'rsvp')
    assert.equal('name' in args, false)
    return args.guests > 2 ? { status: 'quota' } : { status: 'ok' }
  })
  const cookie = `wedding_session=${token}`
  const body = { invite: link, name: 'Nama palsu', attendance: 'yes', guests: 2, message: '' }
  assert.equal((await run(request('rsvp', { body }))).status, 401)
  assert.equal((await run(request('rsvp', { body: { ...body, guests: 3 }, cookie }))).status, 400)
  assert.equal((await run(request('rsvp', { body, cookie }))).status, 200)
})

test('TC-10 RSVP ditutup dikembalikan sebagai galat khusus', async () => {
  const response = await api(async () => ({ status: 'closed' }))(request('rsvp', { body: { invite: link, attendance: 'yes', guests: 1, message: '' }, cookie: `wedding_session=${token}` }))
  assert.equal(response.status, 409)
  assert.deepEqual(await response.json(), { error: 'RSVP sudah ditutup.', code: 'rsvp_closed' })
})

test('TC-11 detail memuat batas dan status RSVP tanpa data admin', async () => {
  const value = { ...guest, rsvpDeadline: '2027-01-31', rsvpClosed: true }
  const response = await api(async () => value)(request('details', { query: { invite: link }, cookie: `wedding_session=${token}` }))
  const body = await response.json()
  assert.deepEqual(body.guest, value)
  for (const key of ['groupId', 'sent', 'filledByAdmin']) assert.equal(key in body.guest, false)
})

test('TC-12 validasi POST menjaga bentuk galat tamu', async () => {
  const run = api(async () => assert.fail('invalid request'))
  const base = request('rsvp', { body: { invite: link }, cookie: `wedding_session=${token}` })
  const cases = [
    [{ ...base, headers: { ...base.headers, origin: 'https://lain.example' } }, 403],
    [{ ...base, headers: { ...base.headers, 'content-type': 'text/plain' } }, 415],
    [{ ...base, body: 'x'.repeat(8193) }, 413],
    [{ ...base, body: [] }, 400],
    [{ ...base, body: '{' }, 400],
    [{ ...base, headers: { ...base.headers, 'content-length': '8193' } }, 413]
  ]
  for (const [req, status] of cases) {
    const response = await run(req)
    assert.equal(response.status, status)
    assert.deepEqual(Object.keys(await response.json()), ['error'])
  }
})

test('TC-13 RSVP tidak hadir dinormalkan dan spam serta ucapan panjang ditolak', async () => {
  let saved
  const run = api(async (action, input) => { saved = input; return { status: 'ok' } })
  const body = { invite: link, attendance: 'no', guests: 2, message: '' }
  const cookie = `wedding_session=${token}`
  assert.equal((await run(request('rsvp', { body, cookie }))).status, 200)
  assert.equal(saved.guests, 0)
  assert.equal((await run(request('rsvp', { body: { ...body, website: 'x' }, cookie }))).status, 400)
  assert.equal((await run(request('rsvp', { body: { ...body, message: 'x'.repeat(1001) }, cookie }))).status, 400)
})

test('TC-14 cookie admin tidak membuka undangan', async () => {
  const run = api(async () => assert.fail('cookie admin tidak boleh memanggil database'))
  const response = await run(request('details', { query: { invite: link }, cookie: `wedding_admin=${token}` }))
  assert.equal(response.status, 401)
})
