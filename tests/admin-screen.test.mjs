import test from 'node:test'
import assert from 'node:assert/strict'

const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const guest = (extra = {}) => ({ id: '1', name: 'Budi & Pasangan', link: 'abc', quota: 2, groupId: null, sent: false, active: true, rsvp: null, ...extra })
const data = guests => ({ summary: { active: guests.length }, guests, groups: [], rsvpDeadline: null })

test('ucapan dibatasi per halaman, diurutkan, dan pesan panjang dapat dibaca', async t => {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
  t.after(() => vite.close())
  const RsvpMessages = (await vite.ssrLoadModule('/src/components/RsvpMessages.vue')).default
  const guests = Array.from({ length: 5 }, (_, i) => guest({ id: String(i), name: `Tamu ${i}`, rsvp: { message: i === 4 ? 'a'.repeat(250) : `Ucapan ${i}`, updatedAt: `2026-12-0${i + 1}T00:00:00.000Z` } }))
  const html = await renderToString(createSSRApp({ render: () => h(RsvpMessages, { guests }) }))
  assert.match(html, /5 ucapan/)
  assert.match(html, /Halaman 1 dari 2/)
  assert.match(html, /Tamu 4/); assert.match(html, /Tamu 2/); assert.doesNotMatch(html, /Tamu 1/)
  assert.match(html, /Baca selengkapnya/); assert.doesNotMatch(html, /a{250}/)
  const empty = await renderToString(createSSRApp({ render: () => h(RsvpMessages, { guests: [guest({ rsvp: { message: '  ' } })] }) }))
  assert.match(empty, /Belum ada ucapan/)
})

test('TC-62 sampai TC-67 pesan, filter, waktu dan salinan revisi', async () => {
  const { linkMessage, codeMessage, filterGuests, savedLabel, rsvpForm } = await import('../src/lib/admin.js')
  const g = guest({ rsvp: { attendance: 'yes', guests: 3, revision: 4 } })
  assert.equal(linkMessage(g, 'https://contoh.example'), "Assalamu'alaikum, Budi & Pasangan. Dengan bahagia kami mengundang Anda ke pernikahan Ihsan & Syifa. Buka undangannya di: https://contoh.example/?invite=abc. Kode aksesnya kami kirim di pesan berikutnya.")
  assert.equal(codeMessage('AB12-CD34-EF56'), 'Kode akses undangan: AB12-CD34-EF56')
  assert.doesNotMatch(linkMessage(g, 'https://contoh.example'), /AB12-CD34/)
  assert.doesNotMatch(codeMessage('AB12-CD34-EF56'), /https:/)
  assert.match(linkMessage(guest({ name: '$& {kode} {tautan}' }), 'https://contoh.example'), /\$& \{kode\} \{tautan\}/)
  const list = [g, guest({ id: '2', name: 'Budi lain', active: false, groupId: 'g', sent: true })]
  assert.deepEqual(filterGuests(list, { name: 'bud', rsvp: 'yes', group: 'none', sent: 'no', active: 'yes' }), [g])
  const dashboard = data(list); const snapshot = structuredClone(dashboard.summary)
  assert.deepEqual(filterGuests(dashboard.guests, { name: 'bud', rsvp: '', group: '', sent: '', active: '' }), list)
  assert.deepEqual(dashboard.summary, snapshot)
  assert.deepEqual(filterGuests(list, { name: 'tidak ada', rsvp: '', group: '', sent: '', active: '' }), [])
  assert.equal(savedLabel(null), 'Belum tercatat')
  assert.match(savedLabel('2027-01-10T18:15:00.000Z'), /11 Januari 2027.*01[.:]15/)
  const form = rsvpForm(g)
  g.rsvp.revision = 5
  assert.deepEqual(form, { attendance: 'yes', guests: 2, revision: 4 })
})

test('TC-68 sampai TC-71 muat, aksi, data stale dan sesi berakhir', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  let mode = 'fail', calls = 0
  const store = createAdminStore({ fetch: async url => {
    if (url.includes('dashboard')) { calls++; return mode === 'fail' ? response({}, 503) : mode === 'auth' ? response({ code: 'unauthenticated', error: 'Masuk lagi' }, 401) : response(data([guest()])) }
    return response({ accessCode: 'AB12-CD34-EF56' })
  } })
  await store.load()
  assert.ok(store.state.loadError)
  assert.equal(store.state.data, null)
  mode = 'ok'; await store.load()
  assert.equal(store.state.view, 'dashboard')
  store.state.data.guests[0].name = 'Lama'
  const count = calls
  let action = await store.act('guest-code', {})
  await action.reloaded
  assert.equal(calls, count + 1)
  assert.equal(store.state.data.guests[0].name, 'Budi & Pasangan')
  mode = 'fail'; action = await store.act('guest-code', {})
  await action.reloaded
  assert.equal(action.ok, true)
  assert.equal(action.data.accessCode, 'AB12-CD34-EF56')
  assert.equal(store.state.stale, true)
  mode = 'auth'; await store.load()
  assert.equal(store.state.view, 'login')
  assert.equal(store.state.data, null)
})

test('TC-72 jawaban muat lama dibuang setelah muat baru atau keluar', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const pending = []
  const store = createAdminStore({ fetch: async url => {
    if (!url.includes('dashboard')) return response({ loggedOut: true })
    const d = deferred(); pending.push(d); return d.promise
  } })
  const a = store.load(), b = store.load()
  pending[1].resolve(response(data([guest({ name: 'Terbaru' })])))
  await b
  pending[0].resolve(response(data([guest({ name: 'Lama' })])))
  await a
  assert.equal(store.state.data.guests[0].name, 'Terbaru')
  const c = store.load()
  await store.logout()
  pending[2].resolve(response(data([guest()])))
  await c
  assert.equal(store.state.data, null)
})

test('TC-73 sampai TC-76 galat login, respons hilang, tamu tersimpan, dan konflik', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  let mode = 'invalid_password'
  const store = createAdminStore({ fetch: async url => {
    if (url.includes('dashboard')) return mode === 'reload-fails' ? response({}, 503) : response(data([guest()]))
    if (url.includes('login')) return response({ code: mode, error: 'Gagal masuk' }, mode === 'login_limited' ? 429 : 401)
    if (mode === 'network') throw new Error('offline')
    if (mode === 'exists') return response({ code: 'guest_exists', error: 'Sudah ada' }, 409)
    if (mode === 'conflict') return response({ code: 'rsvp_conflict', rsvp: { revision: 2 }, error: 'Berubah' }, 409)
    return response({}, 503)
  } })
  for (mode of ['invalid_password', 'login_limited']) { await store.login('x'); assert.equal(store.state.view, 'login'); assert.equal(store.state.message, 'Gagal masuk') }
  mode = 'network'
  let result = await store.createGuest({ id: '1' })
  assert.equal(result.lost, true); assert.equal(result.existing.id, '1')
  result = await store.createGuest({ id: 'tidak-ada' }); assert.equal(result.existing, undefined)
  mode = 'exists'; result = await store.createGuest({ id: '1' }); assert.equal(result.existing.id, '1')
  mode = 'reload-fails'; result = await store.createGuest({ id: '1' }); assert.equal(result.existing, undefined); assert.equal(store.state.stale, true)
  mode = 'network'; result = await store.act('guest-code', {}); assert.equal(result.lost, true); await result.reloaded
  mode = 'conflict'; result = await store.act('guest-rsvp', { revision: 1 }); assert.equal(result.data.rsvp.revision, 2)
})

test('TC-77 dan TC-104 filter dikosongkan tanpa permintaan dan saat keluar', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  let calls = 0
  const store = createAdminStore({ fetch: async url => { calls++; return response(url.includes('dashboard') ? data([guest()]) : { loggedOut: true }) } })
  await store.load()
  Object.assign(store.state.filters, { name: 'Budi', rsvp: 'yes', group: 'none', sent: 'no', active: 'yes' })
  store.clearFilters()
  assert.deepEqual({ ...store.state.filters }, { name: '', rsvp: '', group: '', sent: '', active: '' })
  const { filterGuests } = await import('../src/lib/admin.js')
  assert.equal(filterGuests(store.state.data.guests, store.state.filters).length, 1)
  await new Promise(resolve => setTimeout(resolve, 8000))
  assert.equal(calls, 1)
  Object.assign(store.state.filters, { name: 'Budi', rsvp: 'yes', group: 'none', sent: 'no', active: 'yes' })
  await store.logout()
  assert.deepEqual({ ...store.state.filters }, { name: '', rsvp: '', group: '', sent: '', active: '' })
})

test('TC-78 sampai TC-81 dan TC-105 render keadaan dashboard dengan aman', async t => {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
  t.after(() => vite.close())
  const AdminView = (await vite.ssrLoadModule('/src/views/AdminView.vue')).default
  const GuestDetail = (await vite.ssrLoadModule('/src/components/GuestDetail.vue')).default
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const store = createAdminStore({ fetch: async () => response({}) })
  const render = () => renderToString(createSSRApp({ render: () => h(AdminView, { store }) }))
  store.state.view = 'login'
  let html = await render()
  assert.match(html, /Masuk/); assert.doesNotMatch(html, /Daftar admin/)
  store.state.view = 'loading'; store.state.loadError = 'Gagal'
  html = await render(); assert.match(html, /Gagal/); assert.doesNotMatch(html, /Ringkasan kehadiran|<strong[^>]*>0<\/strong>/)
  store.state.view = 'dashboard'; store.state.data = data([])
  html = await render(); assert.match(html, /Belum ada tamu\./); assert.match(html, /Tambah tamu/)
  const g = guest({ rsvp: { attendance: 'yes', guests: 3, filledByAdmin: true, message: '', revision: 1 } })
  store.state.data = data([g, guest({ id: '2', name: 'Citra' })])
  html = await render(); assert.match(html, /Melebihi kuota/); assert.match(html, /Diisi admin/); assert.equal((html.match(/<li\b/g) || []).length, 2)
  g.quota = 3; store.state.data = data([g]); html = await render(); assert.doesNotMatch(html, /Melebihi kuota/)
  store.state.data = data([g, guest({ id: '2', name: 'Citra' })]); store.state.filters.name = 'tidak cocok'
  html = await render(); assert.match(html, /Ringkasan kehadiran/); assert.match(html, /<strong[^>]*>2<\/strong>/); assert.match(html, /Tidak ada tamu yang cocok\./); assert.match(html, /Hapus filter/); assert.doesNotMatch(html, /Belum ada tamu\./)
  const detail = await renderToString(createSSRApp({ render: () => h(GuestDetail, { guest: guest({ name: '<img src=x>', active: false }), groups: [], store }) }))
  assert.match(detail, /&lt;img src=x&gt;/); assert.doesNotMatch(detail, /Isi RSVP/)
})

test('aksi yang selesai setelah keluar tidak memuat ulang data tamu', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const pending = deferred()
  let loads = 0
  const store = createAdminStore({ fetch: async url => {
    if (url.includes('dashboard')) { loads++; return response(data([guest()])) }
    if (url.includes('logout')) return response({ loggedOut: true })
    return pending.promise
  } })
  await store.load()
  const action = store.act('guest-code', {})
  await store.logout()
  pending.resolve(response({ accessCode: 'AB12-CD34-EF56' }))
  await action
  assert.equal(loads, 1)
  assert.equal(store.state.data, null)
  assert.equal(store.state.view, 'login')
})

test('TC-71 sesi berakhir saat menyimpan menghapus data dan filter', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const store = createAdminStore({ fetch: async url => url.includes('dashboard') ? response(data([guest()])) : response({ code: 'unauthenticated', error: 'Sesi berakhir. Masuk lagi.' }, 401) })
  await store.load()
  store.state.filters.name = 'Budi'
  await store.act('guest-sent', {})
  assert.equal(store.state.view, 'login')
  assert.equal(store.state.data, null)
  assert.equal(store.state.filters.name, '')
})

test('TC-75 respons tidak valid dan respons terlambat dianggap hilang', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const oldTimeout = AbortSignal.timeout
  const pending = deferred()
  let mode = 'bad'
  try {
    AbortSignal.timeout = () => oldTimeout(30)
    const store = createAdminStore({ fetch: async url => url.includes('dashboard') ? response(data([guest()])) : mode === 'bad' ? new Response('bukan json') : pending.promise })
    let result = await store.act('guest-code', {})
    assert.equal(result.lost, true)
    await result.reloaded
    mode = 'late'
    result = await store.act('guest-code', {})
    assert.equal(result.lost, true)
    pending.resolve(response({ accessCode: 'LATE' }))
    await result.reloaded
    assert.equal(result.data, undefined)
  } finally { AbortSignal.timeout = oldTimeout }
})

test('TC-75 HTTP 503 kode dianggap hilang dan memuat ulang daftar', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  let count = 0
  const store = createAdminStore({ fetch: async url => {
    if (url.includes('dashboard')) { count++; return response(data([guest()])) }
    return response({ code: 'unavailable', error: 'Data belum bisa diproses.' }, 503)
  } })
  const result = await store.act('guest-code', {})
  assert.equal(result.lost, true)
  await result.reloaded
  assert.equal(count, 1)
})

test('TC-76 kirim ulang konflik memakai revisi terbaru tanpa mengubah isian semula', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const inputs = []
  const store = createAdminStore({ fetch: async (url, options) => {
    if (url.includes('dashboard')) return response(data([guest()]))
    inputs.push(JSON.parse(options.body))
    return inputs.length === 1 ? response({ code: 'rsvp_conflict', error: 'Berubah', rsvp: { revision: 2, attendance: 'yes', guests: 1, message: '' } }, 409) : response({ saved: true })
  } })
  const form = { id: '1', attendance: 'no', guests: 0, revision: 1 }
  const conflict = await store.act('guest-rsvp', form)
  assert.deepEqual(form, { id: '1', attendance: 'no', guests: 0, revision: 1 })
  const result = await store.act('guest-rsvp', { ...form, revision: conflict.data.rsvp.revision })
  assert.equal(result.ok, true)
  assert.deepEqual(inputs.map(x => x.revision), [1, 2])
  await result.reloaded
})

test('baris tamu menampilkan kelompok dan kuota undangan', async t => {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
  t.after(() => vite.close())
  const AdminView = (await vite.ssrLoadModule('/src/views/AdminView.vue')).default
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const store = createAdminStore({ fetch: async () => response({}) })
  store.state.view = 'dashboard'
  store.state.data = { ...data([guest({ groupId: 'g', quota: 2 })]), groups: [{ id: 'g', name: 'Teman' }] }
  const html = await renderToString(createSSRApp({ render: () => h(AdminView, { store }) }))
  assert.match(html, /Teman/)
  assert.match(html, /Kuota 2/)
})

test('kode baru tidak dapat diminta sebelum daftar kedaluwarsa dimuat kembali', async t => {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
  t.after(() => vite.close())
  const Detail = (await vite.ssrLoadModule('/src/components/GuestDetail.vue')).default
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const store = createAdminStore({ fetch: async () => response({}) })
  store.state.stale = true
  const html = await renderToString(createSSRApp({ render: () => h(Detail, { guest: guest(), groups: [], store }) }))
  assert.match(html, /<button[^>]*disabled[^>]*>Buat kode baru<\/button>/)
})

test('hasil hilang dan daftar gagal dimuat tidak diklaim tersimpan', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  let first = true
  const store = createAdminStore({ fetch: async url => {
    if (!url.includes('dashboard')) throw new Error('offline')
    if (first) { first = false; return response(data([guest()])) }
    return response({}, 503)
  } })
  await store.load()
  const result = await store.act('guest-code', {})
  await result.reloaded
  assert.equal(store.state.staleMessage, 'Daftar belum terbaru.')
})

test('kode lama hilang saat hasil kode baru hilang atau konflik', async () => {
  const { createCodePanel } = await import('../src/lib/admin.js')
  for (const failure of [{ lost: true }, { code: 'code_conflict' }]) {
    const panel = createCodePanel()
    await panel.replace(async () => ({ ok: true, data: { accessCode: 'LAMA' } }))
    assert.equal(panel.code.value, 'LAMA')
    const pending = deferred()
    const result = panel.replace(() => pending.promise)
    assert.equal(panel.code.value, '')
    pending.resolve(failure)
    await result
    assert.equal(panel.code.value, '')
  }
})

test('logout gagal mempertahankan dashboard dan memberi galat', async () => {
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const store = createAdminStore({ fetch: async url => url.includes('dashboard') ? response(data([guest()])) : response({}, 503) })
  await store.load(); await store.logout()
  assert.equal(store.state.view, 'dashboard')
  assert.match(store.state.message, /Keluar/)
})

test('batas kosong wajib diisi dan tombol kosongkan tetap terpisah', async t => {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
  t.after(() => vite.close())
  const AdminView = (await vite.ssrLoadModule('/src/views/AdminView.vue')).default
  const { createAdminStore } = await import('../src/lib/admin-store.js')
  const store = createAdminStore({ fetch: async () => response({}) })
  store.state.view = 'dashboard'; store.state.data = { ...data([]), rsvpDeadline: '2027-01-01' }
  const html = await renderToString(createSSRApp({ render: () => h(AdminView, { store }) }))
  assert.match(html, /<input[^>]*type="date"[^>]*required/)
  assert.match(html, /<button type="button"[^>]*>Kosongkan batas<\/button>/)
  store.state.codeBusy = true; store.state.data = data([guest()])
  const busyHtml = await renderToString(createSSRApp({ render: () => h(AdminView, { store }) }))
  for (const label of ['Keluar', 'Tambah tamu', 'Kelola kelompok', 'Muat ulang']) assert.match(busyHtml, new RegExp(`<button[^>]*disabled[^>]*>${label}</button>`))
  assert.match(busyHtml, /<li[^>]*><button[^>]*disabled/)
  const Detail = (await vite.ssrLoadModule('/src/components/GuestDetail.vue')).default
  const detailHtml = await renderToString(createSSRApp({ render: () => h(Detail, { guest: guest(), groups: [], store }) }))
  assert.match(detailHtml, /<button[^>]*disabled[^>]*>Tutup<\/button>/)
})

test('panel kode mengunci navigasi sampai respons diterima', async () => {
  const { createCodePanel } = await import('../src/lib/admin.js')
  const pending = deferred(), navigation = { locked: false }
  const panel = createCodePanel(value => { navigation.locked = value })
  assert.equal(panel.busy.value, false)
  const operation = panel.replace(() => pending.promise)
  assert.equal(panel.busy.value, true)
  assert.equal(navigation.locked, true)
  pending.resolve({ ok: true, data: { accessCode: 'KODE-BARU' } })
  await operation
  assert.equal(panel.busy.value, false)
  assert.equal(navigation.locked, false)
  assert.equal(panel.code.value, 'KODE-BARU')
})
