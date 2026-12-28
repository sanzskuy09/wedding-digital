import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

let vite, Card
before(async () => {
  vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
  Card = (await vite.ssrLoadModule('/src/components/RsvpCard.vue')).default
})
after(() => vite?.close())
const guest = (extra = {}) => ({ name: 'Tamu', quota: 2, rsvp: null, rsvpDeadline: null, rsvpClosed: false, ...extra })
const render = g => renderToString(createSSRApp({ render: () => h(Card, { guest: g, save: async () => ({ ok: true }) }) }))
const response = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }

test('TC-55 batas WIB dan label tanggal', async () => {
  const { closesAt, deadlineLabel } = await import('../src/lib/rsvp-deadline.js')
  assert.equal(closesAt('2027-01-31'), Date.parse('2027-01-31T17:00:00Z'))
  assert.equal(closesAt(null), Infinity)
  assert.equal(deadlineLabel('2027-01-31'), '31 Januari 2027')
})

test('TC-56 sampai TC-59 formulir, status tertutup, dan teks aman', async () => {
  let html = await render(guest())
  assert.match(html, /<form/)
  assert.doesNotMatch(html, /Konfirmasi paling lambat/)
  html = await render(guest({ rsvpDeadline: '2027-01-31' }))
  assert.match(html, /31 Januari 2027/)
  html = await render(guest({ name: '<b>x</b>', rsvpClosed: true, rsvp: { attendance: 'yes', guests: 2, message: '<b>x</b>' } }))
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/)
  assert.match(html, /2 orang/)
  assert.doesNotMatch(html, /<form|Ubah konfirmasi|<b>x<\/b>/)
  html = await render(guest({ rsvpClosed: true }))
  assert.match(html, /RSVP sudah ditutup\./)
})

test('TC-97 respons lama tidak menimpa simpanan atau refresh baru', async () => {
  const { createInvitationStore } = await import('../src/lib/invitation-store.js')
  for (const fail of [false, true]) {
    const a = deferred(), b = deferred(); let count = 0
    const store = createInvitationStore({ invite: 'a'.repeat(32), fetch: async (url) => {
      if (url.includes('rsvp')) return response({ saved: true })
      count++
      if (count === 1) return response({ guest: guest(), details: {} })
      return count === 2 ? a.promise : b.promise
    } })
    await store.load()
    const old = store.refresh()
    const save = store.saveRsvp({ attendance: 'yes', guests: 2, message: ' baru ', website: '' })
    await Promise.resolve()
    b.resolve(fail ? response({}, 503) : response({ guest: guest({ rsvp: { attendance: 'no', guests: 0, message: 'admin' } }), details: {} }))
    await save
    a.resolve(response({ guest: guest(), details: {} }))
    await old
    assert.equal(store.state.invitation.guest.rsvp.message, fail ? 'baru' : 'admin')
  }
})

test('TC-98 sampai TC-101 status server terbaru, penutupan sementara, dan sesi', async () => {
  const { createInvitationStore } = await import('../src/lib/invitation-store.js')
  let next = response({ guest: guest(), details: {} })
  let save = response({ saved: true })
  const store = createInvitationStore({ invite: 'a'.repeat(32), fetch: async url => url.includes('rsvp') ? save : next })
  await store.load()
  next = response({}, 503)
  await store.saveRsvp({ attendance: 'no', guests: 2, message: ' Doa ' })
  assert.equal(store.state.invitation.guest.rsvp.guests, 0)
  await store.saveRsvp({ attendance: 'yes', guests: 2, message: 'hadir' })
  assert.equal(store.state.invitation.guest.rsvp.attendance, 'yes')
  next = response({ guest: guest({ rsvp: { attendance: 'no', guests: 0, message: 'admin' } }), details: {} })
  await store.refresh()
  assert.equal(store.state.invitation.guest.rsvp.message, 'admin')
  assert.equal(store.state.invitation.guest.rsvp.attendance, 'no')
  for (const closed of [false, true]) {
    const html = await render({ ...store.state.invitation.guest, rsvpClosed: closed })
    assert.match(html, /Belum bisa hadir/)
    assert.doesNotMatch(html, /Hadir, 2 orang/)
  }
  save = response({ code: 'rsvp_closed', error: 'RSVP sudah ditutup.' }, 409)
  next = response({}, 503)
  await store.saveRsvp({ attendance: 'yes', guests: 2, message: '' })
  assert.equal(store.state.invitation.guest.rsvpClosed, true)
  for (const deadline of ['2099-01-01', null]) {
    store.state.invitation.guest.rsvpClosed = true
    next = response({ guest: guest({ rsvpDeadline: deadline }), details: {} })
    await store.refresh()
    assert.equal(store.state.invitation.guest.rsvpClosed, false)
    assert.match(await render(store.state.invitation.guest), /<form/)
  }
  next = response({}, 401)
  await store.refresh()
  assert.equal(store.state.invitation, null)
})

test('pemanggilan pertama yang gagal memberi galat, refresh gagal mempertahankan data', async () => {
  const { createInvitationStore } = await import('../src/lib/invitation-store.js')
  let next = response({}, 503)
  const store = createInvitationStore({ invite: 'a'.repeat(32), fetch: async () => next })
  await assert.rejects(store.load(), /Undangan belum bisa dimuat/)
  next = response({ guest: guest(), details: {} })
  await store.load()
  next = response({}, 503)
  await store.refresh()
  assert.equal(store.state.invitation.guest.name, 'Tamu')
})

test('TC-99 respons details lama tidak membuka kembali RSVP setelah ditolak tutup', async () => {
  const { createInvitationStore } = await import('../src/lib/invitation-store.js')
  const old = deferred(); let count = 0
  const store = createInvitationStore({ invite: 'a'.repeat(32), fetch: async url => {
    if (url.includes('rsvp')) return response({ code: 'rsvp_closed', error: 'RSVP sudah ditutup.' }, 409)
    count++
    if (count === 1) return response({ guest: guest({ rsvp: { attendance: 'no', guests: 0, message: 'lama' } }), details: {} })
    if (count === 2) return old.promise
    return response({}, 503)
  } })
  await store.load()
  const pending = store.refresh()
  await store.saveRsvp({ attendance: 'yes', guests: 2, message: '' })
  old.resolve(response({ guest: guest(), details: {} }))
  await pending
  assert.equal(store.state.invitation.guest.rsvpClosed, true)
  assert.equal(store.state.invitation.guest.rsvp.message, 'lama')
})
