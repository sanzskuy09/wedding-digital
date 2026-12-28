import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

const token = 'a'.repeat(64)
const id = '12345678-1234-4234-8234-123456789abc'
const passwordHash = 'a'.repeat(32) + ':' + 'b'.repeat(128)
const routes = ['login', 'logout', 'dashboard', 'guest-create', 'guest-update', 'guest-active', 'guest-sent', 'guest-code', 'guest-rsvp', 'group-create', 'group-update', 'deadline']
const values = {
  login: { password: 'rahasia' }, logout: {}, 'guest-create': { id, name: 'Tamu', quota: 2, groupId: null },
  'guest-update': { id, name: 'Tamu', quota: 2, groupId: null }, 'guest-active': { id, active: true }, 'guest-sent': { id, sent: true },
  'guest-code': { id, codeRevision: 1 }, 'guest-rsvp': { id, attendance: 'yes', guests: 2, revision: null },
  'group-create': { name: 'Teman' }, 'group-update': { id, name: 'Teman' }, deadline: { rsvpDeadline: null }
}
function request(route, overrides = {}) {
  const method = route === 'dashboard' ? 'GET' : 'POST'
  return { method, query: { route }, headers: { host: 'contoh.example', origin: 'https://contoh.example', 'content-type': 'application/json', cookie: `wedding_admin=${token}` }, body: values[route] ?? {}, ...overrides }
}
async function create(options = {}) {
  const { createAdminApi } = await import('../server/admin.js')
  return createAdminApi({ passwordHash, secure: true, makeToken: () => token, makeCode: () => 'AB12CD34EF56', rpc: async action => action === 'session' ? true : { status: 'ok' }, ...options })
}

test('TC-40 route tidak dikenal, properti prototype dan array ditolak', async () => {
  const run = await create()
  for (const route of ['x', 'constructor', ['login', 'login'], 'register']) {
    const res = await run(request(route))
    assert.equal(res.status, 404)
    assert.equal((await res.json()).code, 'not_found')
  }
})

test('TC-41 seluruh route menolak method salah dengan Allow', async () => {
  const run = await create()
  for (const route of routes) {
    const method = route === 'dashboard' ? 'POST' : 'GET'
    const res = await run(request(route, { method }))
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('Allow'), method === 'GET' ? 'POST' : 'GET')
  }
})

test('TC-42 validasi origin, jenis, ukuran dan bentuk didahulukan', async () => {
  const run = await create()
  for (const route of routes.filter(x => x !== 'dashboard')) {
    const base = request(route)
    for (const [headers, body, status, code] of [
      [{ origin: undefined }, {}, 403, 'forbidden_origin'], [{ origin: 'https://lain.example' }, {}, 403, 'forbidden_origin'],
      [{ 'content-type': 'text/plain' }, {}, 415, 'unsupported_type'], [{}, 'x'.repeat(8193), 413, 'too_large'],
      [{}, [], 400, 'invalid_input'], [{ origin: undefined, 'content-type': 'text/plain' }, [], 403, 'forbidden_origin'], [{ 'content-type': 'text/plain' }, 'x'.repeat(8193), 415, 'unsupported_type'], [{}, 'x'.repeat(8193), 413, 'too_large']
    ]) {
      const res = await run({ ...base, headers: { ...base.headers, ...headers }, body })
      assert.equal(res.status, status, route)
      assert.equal((await res.json()).code, code, route)
    }
  }
})

test('TC-43 setiap route selain login mewajibkan sesi sebelum memeriksa isian', async () => {
  let calls = []
  const run = await create({ rpc: async action => { calls.push(action); return false } })
  for (const route of routes.filter(x => x !== 'login')) {
    const base = request(route)
    for (const cookie of ['', `wedding_session=${token}`, `wedding_admin=${token}`]) {
      calls = []
      const res = await run({ ...base, body: {}, headers: { ...base.headers, cookie } })
      assert.equal(res.status, 401, route)
      assert.equal((await res.json()).code, 'unauthenticated')
      assert.ok(calls.every(x => x === 'session'))
    }
  }
})

test('TC-44 isian tidak sah ditolak sebelum operasi', async () => {
  let calls = []
  const run = await create({ rpc: async action => { calls.push(action); return true } })
  const bad = [
    ...['', ' ', 'x'.repeat(101), 'a\0b'].map(name => ['guest-create', { name }]),
    ...[0, 4, 1.5, '2'].map(quota => ['guest-create', { quota }]),
    ['guest-create', { groupId: undefined }], ['guest-create', { id: 'x' }], ['guest-create', { id: '12345678-1234-1234-8234-123456789abc' }],
    ...['', ' ', 'x'.repeat(101), 'a\0b'].map(name => ['guest-update', { name }]),
    ...[0, 4, 1.5, '2'].map(quota => ['guest-update', { quota }]),
    ['guest-update', { id: 'x' }], ['guest-update', { groupId: undefined }],
    ['guest-active', { active: 1 }], ['guest-sent', { sent: 1 }],
    ...[0, undefined, 2147483648].map(revision => ['guest-rsvp', { revision }]),
    ['guest-rsvp', { attendance: 'yes', guests: 0 }], ['guest-rsvp', { attendance: 'yes', guests: 4 }], ['guest-rsvp', { attendance: 'no', guests: 1 }],
    ...['2027-02-30', '0000-01-01', '2027-1-1', undefined].map(rsvpDeadline => ['deadline', { rsvpDeadline }]),
    ['group-create', { name: '' }], ['group-update', { id: 'x' }], ['guest-code', { codeRevision: 0 }]
  ]
  for (const [route, change] of bad) {
    calls = []
    const res = await run(request(route, { body: { ...values[route], ...change } }))
    assert.equal(res.status, 400, `${route} ${JSON.stringify(change)}`)
    assert.equal((await res.json()).code, 'invalid_input')
    assert.deepEqual(calls, ['session'])
  }
})

test('TC-45 limites, Unicode, tanggal lampau dan field tambahan diterima', async () => {
  const inputs = []
  const run = await create({ rpc: async (action, input) => { if (action === 'session') return true; inputs.push(input); return { status: 'ok', guest: { id, name: 'Tamu', link: 'a'.repeat(32) } } } })
  for (const quota of [1, 3]) {
    const res = await run(request('guest-create', { body: { ...values['guest-create'], name: `  ${'😀'.repeat(100)}  `, quota, extra: 1 } }))
    assert.equal(res.status, 201)
    assert.equal(inputs.at(-1).name, '😀'.repeat(100))
  }
  for (const rsvpDeadline of [null, '2000-01-01']) assert.equal((await run(request('deadline', { body: { rsvpDeadline } }))).status, 200)
})

test('TC-46 sampai TC-48 login dan logout mengelola cookie tanpa membocorkan token', async () => {
  const { hashPassword } = await import('../server/password.js')
  const stored = await hashPassword(' a ')
  const calls = []
  const run = await create({ passwordHash: stored, rpc: async (action, input) => { calls.push([action, input]); return action === 'session' ? true : { status: input?.valid === false ? 'denied' : 'ok' } } })
  let res = await run(request('login', { body: { password: ' a ' } }))
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { loggedIn: true })
  assert.match(res.headers.get('set-cookie'), /^wedding_admin=.*Path=\/api\/admin; HttpOnly; Secure; SameSite=Lax; Max-Age=86400$/)
  res = await run(request('login', { body: { password: 'a' } }))
  assert.equal(res.status, 401)
  assert.equal(res.headers.get('set-cookie'), null)
  const previous = calls.length
  assert.equal((await run(request('login', { body: { password: '' } }))).status, 400)
  assert.equal(calls.length, previous)
  res = await run(request('logout'))
  assert.equal(res.status, 200)
  assert.deepEqual(calls.at(-1), ['logout', { session: token }])
  assert.deepEqual(await res.json(), { loggedOut: true })
  assert.match(res.headers.get('set-cookie'), /Path=\/api\/admin.*Max-Age=0/)
  const insecure = await create({ secure: false, passwordHash: stored, rpc: async () => ({ status: 'ok' }) })
  const req = request('login', { body: { password: ' a ' } }); req.headers.origin = 'http://contoh.example'
  assert.doesNotMatch((await insecure(req)).headers.get('set-cookie'), /Secure/)
})

test('TC-49 sampai TC-51 hasil database, kode akses, galat dan header aman', async () => {
  const cases = [
    ['guest-create', 'exists', 409, 'guest_exists'], ['guest-create', 'duplicate', 409, 'duplicate_name'], ['guest-create', 'group_missing', 409, 'group_missing'],
    ['guest-update', 'missing', 404, 'guest_missing'], ['guest-update', 'quota', 409, 'quota_below_rsvp'], ['guest-code', 'conflict', 409, 'code_conflict'],
    ['guest-rsvp', 'inactive', 409, 'guest_inactive'], ['guest-rsvp', 'conflict', 409, 'rsvp_conflict'], ['guest-rsvp', 'quota', 409, 'over_quota'],
    ['group-update', 'missing', 404, 'group_missing'], ['group-update', 'taken', 409, 'group_name_taken']
  ]
  for (const [route, status, http, code] of cases) {
    const run = await create({ rpc: async action => action === 'session' ? true : { status, rsvp: { attendance: 'no', guests: 0 } } })
    const res = await run(request(route))
    assert.equal(res.status, http, route)
    assert.equal((await res.json()).code, code)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  }
  for (const route of ['guest-create', 'guest-code']) {
    let input
    const run = await create({ rpc: async (action, data) => { if (action === 'session') return true; input = data; return { status: 'ok', guest: { id, name: 'Tamu', link: 'a'.repeat(32) } } } })
    const res = await run(request(route))
    assert.equal(res.status, route === 'guest-create' ? 201 : 200)
    assert.equal((await res.json()).accessCode, 'AB12-CD34-EF56')
    assert.equal(input.code, 'AB12CD34EF56')
  }
  for (const hash of ['', 'rusak']) {
    const run = await create({ passwordHash: hash })
    assert.equal((await run(request('dashboard'))).status, 503)
  }
  const run = await create({ rpc: async () => { throw new Error('rahasia') } })
  const res = await run(request('dashboard'))
  assert.equal(res.status, 503)
  assert.doesNotMatch(JSON.stringify(await res.json()), /rahasia/)
})

test('TC-52 hash asin acak, verifikasi dan skrip stdin kosong', async () => {
  const { hashPassword, verifyPassword } = await import('../server/password.js')
  const one = await hashPassword('rahasia')
  const two = await hashPassword('rahasia')
  assert.notEqual(one, two)
  assert.match(one, /^[a-f0-9]{32}:[a-f0-9]{128}$/)
  assert.equal(await verifyPassword('rahasia', one), true)
  assert.equal(await verifyPassword('salah', one), false)
  assert.equal(spawnSync(process.execPath, ['scripts/admin-password.mjs'], { input: '' }).status, 1)
})

test('TC-96 server pengembangan mempertahankan parameter berulang dan batas body', async t => {
  const { createServer } = await import('node:http')
  const { createDevApi } = await import('../server/dev-api.js')
  const { createInvitationApi } = await import('../server/invitations.js')
  let calls = 0
  const run = await create({ secure: false, rpc: async action => { calls++; return action === 'session' ? true : { summary: {} } } })
  const invitation = createInvitationApi({ secure: false, rpc: async () => { calls++; return {} } })
  const server = createServer((req, res) => req.url.startsWith('/api/admin') ? createDevApi(run)(req, res) : createDevApi(invitation)(req, res))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  let res = await fetch(`${base}/api/admin?route=login&route=dashboard`, { headers: { cookie: `wedding_admin=${token}` } })
  assert.equal(res.status, 404)
  assert.equal(calls, 0)
  res = await fetch(`${base}/api/admin?route=dashboard`, { headers: { cookie: `wedding_admin=${token}` } })
  assert.equal(res.status, 200)
  res = await fetch(`${base}/api/invitation?route=details&invite=${'a'.repeat(32)}&invite=${'a'.repeat(32)}`, { headers: { cookie: `wedding_session=${token}` } })
  assert.equal(res.status, 401)
  res = await fetch(`${base}/api/admin?route=logout`, { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: 'x'.repeat(8193) })
  assert.equal(res.status, 413)
})

test('TC-47 pembatasan login dan input password dipertahankan', async () => {
  const { hashPassword } = await import('../server/password.js')
  const hash = await hashPassword(' a ')
  const seen = []
  const run = await create({ passwordHash: hash, rpc: async (action, input) => { seen.push(input); return { status: 'limited' } } })
  const res = await run(request('login', { body: { password: ' a ' } }))
  assert.equal(res.status, 429)
  assert.equal((await res.json()).code, 'login_limited')
  assert.equal(seen[0].valid, true)
})

test('TC-49 seluruh hasil operasi admin sesuai kontrak', async () => {
  const cases = [
    ['guest-create', 'exists', 'guest_exists', 409], ['guest-create', 'duplicate', 'duplicate_name', 409], ['guest-create', 'group_missing', 'group_missing', 409],
    ['guest-update', 'missing', 'guest_missing', 404], ['guest-update', 'group_missing', 'group_missing', 409], ['guest-update', 'duplicate', 'duplicate_name', 409], ['guest-update', 'quota', 'quota_below_rsvp', 409],
    ['guest-code', 'missing', 'guest_missing', 404], ['guest-code', 'conflict', 'code_conflict', 409],
    ['guest-rsvp', 'missing', 'guest_missing', 404], ['guest-rsvp', 'inactive', 'guest_inactive', 409], ['guest-rsvp', 'conflict', 'rsvp_conflict', 409], ['guest-rsvp', 'quota', 'over_quota', 409],
    ['group-update', 'missing', 'group_missing', 404], ['group-update', 'taken', 'group_name_taken', 409]
  ]
  for (const [route, result, code, status] of cases) {
    const answer = { attendance: 'no', guests: 0, message: '', revision: 2, filledByAdmin: false, updatedAt: null }
    const run = await create({ rpc: async action => action === 'session' ? true : { status: result, rsvp: answer } })
    const res = await run(request(route)); const body = await res.json()
    assert.equal(res.status, status); assert.equal(body.code, code)
    if (code === 'rsvp_conflict') assert.deepEqual(body.rsvp, answer)
  }
  for (const route of ['guest-active', 'guest-sent']) {
    const run = await create({ rpc: async action => action === 'session' ? true : undefined })
    assert.equal((await run(request(route))).status, 404)
  }
  const group = await create({ rpc: async action => action === 'session' ? true : undefined })
  assert.equal((await group(request('group-create'))).status, 409)
})

test('TC-51 konfigurasi salah memberi 503 untuk semua route', async () => {
  for (const hash of ['', 'rusak']) for (const route of routes) {
    const run = await create({ passwordHash: hash })
    const res = await run(request(route))
    assert.equal(res.status, 503, route)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal((await res.json()).code, 'unavailable')
  }
})

test('TC-52 skrip menghasilkan hash yang dapat memeriksa stdin tanpa trim', async () => {
  const { verifyPassword } = await import('../server/password.js')
  const output = spawnSync(process.execPath, ['scripts/admin-password.mjs'], { input: ' kata sandi ', encoding: 'utf8' })
  assert.equal(output.status, 0)
  assert.match(output.stdout.trim(), /^[a-f0-9]{32}:[a-f0-9]{128}$/)
  assert.equal(await verifyPassword(' kata sandi ', output.stdout.trim()), true)
  assert.equal(await verifyPassword('kata sandi', output.stdout.trim()), false)
})

test('TC-49 tindakan berhasil mengembalikan saved', async () => {
  for (const route of ['guest-update', 'guest-active', 'guest-sent', 'guest-rsvp', 'group-update', 'deadline']) {
    const run = await create({ rpc: async action => action === 'session' || action === 'guest-active' || action === 'guest-sent' || action === 'deadline' ? true : { status: 'ok' } })
    assert.deepEqual(await (await run(request(route))).json(), { saved: true }, route)
  }
})

test('TC-50 dashboard tidak mengandung kode akses', async () => {
  const dashboard = { summary: {}, guests: [], groups: [], rsvpDeadline: null }
  const run = await create({ rpc: async action => action === 'session' ? true : dashboard })
  const result = await (await run(request('dashboard'))).json()
  assert.deepEqual(result, dashboard)
  assert.equal('accessCode' in result, false)
})
