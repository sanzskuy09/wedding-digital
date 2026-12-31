import { randomBytes } from 'node:crypto'
import { json, readPost } from './invitations.js'
import { verifyPassword } from './password.js'

const methods = { login: 'POST', logout: 'POST', dashboard: 'GET', 'guest-create': 'POST', 'guest-update': 'POST', 'guest-active': 'POST', 'guest-delete': 'POST', 'guest-sent': 'POST', 'guest-code': 'POST', 'guest-rsvp': 'POST', 'group-create': 'POST', 'group-update': 'POST', deadline: 'POST' }
const errors = {
  not_found: [404, 'Halaman tidak ditemukan.'], method_not_allowed: [405, 'Metode tidak diizinkan.'],
  unauthenticated: [401, 'Sesi berakhir. Masuk lagi.'], invalid_password: [401, 'Password salah.'],
  login_limited: [429, 'Terlalu banyak percobaan. Coba lagi dalam 10 menit.'],
  guest_missing: [404, 'Undangan tidak ditemukan.'], group_missing: [409, 'Kelompok tidak ditemukan. Muat ulang daftar.'],
  guest_exists: [409, 'Undangan ini sudah tersimpan.'], duplicate_name: [409, 'Nama ini sudah dipakai undangan lain.'],
  quota_below_rsvp: [409, 'Kuota tidak bisa di bawah jumlah orang yang sudah konfirmasi hadir.'],
  code_conflict: [409, 'Kode sudah diganti. Muat ulang, lalu buat kode baru lagi.'],
  guest_inactive: [409, 'Undangan nonaktif. Aktifkan dulu untuk mengisi RSVP.'],
  guest_still_active: [409, 'Nonaktifkan tamu sebelum menghapusnya.'],
  rsvp_conflict: [409, 'RSVP ini baru saja berubah. Periksa jawaban terbaru sebelum menyimpan.'],
  over_quota: [409, 'Jumlah orang melebihi kuota undangan.'], group_name_taken: [409, 'Nama kelompok sudah dipakai.'],
  unavailable: [503, 'Data belum bisa diproses. Silakan coba lagi.']
}
const failure = (code, extra = {}, status = errors[code][0]) => json({ error: errors[code][1], code, ...extra }, status)
const invalid = error => json({ error, code: 'invalid_input' }, 400)
const invalidData = 'Data tidak valid.'
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const uuid4 = value => uuid(value) && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const integer = n => Number.isInteger(n) && n >= 1 && n <= 2147483647
const name = (value, max) => typeof value === 'string' && !value.includes('\0') && [...value.trim()].length >= 1 && [...value.trim()].length <= max
const date = value => {
  if (value === null) return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false
  const d = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
}
function validate(route, body) {
  const input = { ...body }
  if (route === 'login') return typeof body.password === 'string' && body.password.length ? { input } : { error: 'Password harus diisi.' }
  if (['guest-create', 'guest-update', 'group-create', 'group-update'].includes(route)) {
    const group = route.startsWith('group-')
    if (!name(body.name, group ? 50 : 100)) return { error: group ? 'Nama kelompok harus diisi, maksimal 50 karakter.' : 'Nama harus diisi, maksimal 100 karakter.' }
    input.name = body.name.trim()
  }
  if (['guest-create', 'guest-update'].includes(route)) {
    if (!Number.isInteger(body.quota) || body.quota < 1 || body.quota > 3) return { error: 'Kuota harus 1 sampai 3 orang.' }
    if (body.groupId !== null && !uuid(body.groupId)) return { error: invalidData }
    if (body.allowDuplicate !== undefined && typeof body.allowDuplicate !== 'boolean') return { error: invalidData }
    input.allowDuplicate = body.allowDuplicate ?? false
  }
  if (route === 'guest-create' ? !uuid4(body.id) : ['guest-update', 'guest-active', 'guest-delete', 'guest-sent', 'guest-code', 'guest-rsvp', 'group-update'].includes(route) && !uuid(body.id)) return { error: invalidData }
  if ((route === 'guest-active' && typeof body.active !== 'boolean') || (route === 'guest-sent' && typeof body.sent !== 'boolean') || (route === 'guest-code' && !integer(body.codeRevision))) return { error: invalidData }
  if (route === 'guest-rsvp') {
    if (!['yes', 'no'].includes(body.attendance) || !Number.isInteger(body.guests) || (body.attendance === 'yes' ? body.guests < 1 || body.guests > 3 : body.guests !== 0)) return { error: 'Kehadiran atau jumlah orang tidak valid.' }
    if (body.revision !== null && !integer(body.revision)) return { error: invalidData }
  }
  if (route === 'deadline' && !date(body.rsvpDeadline)) return { error: 'Tanggal batas tidak valid.' }
  return { input }
}

export function createAdminApi({ rpc, passwordHash, makeToken = () => randomBytes(32).toString('hex'), makeCode = () => randomBytes(6).toString('hex').toUpperCase(), secure = true }) {
  return async function handle(req) {
    const route = req.query.route
    if (typeof route !== 'string' || !Object.hasOwn(methods, route)) return failure('not_found')
    if (req.method !== methods[route]) return json({ error: errors.method_not_allowed[1], code: 'method_not_allowed' }, 405, { Allow: methods[route] })
    let body = {}
    if (req.method === 'POST') {
      const parsed = readPost(req, secure)
      if (parsed.error) return json({ error: parsed.error, code: parsed.code }, parsed.status)
      body = parsed.body
    }
    try {
      if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(passwordHash || '')) return failure('unavailable')
      const session = req.headers.cookie?.match(/(?:^|;\s*)wedding_admin=([a-f0-9]{64})(?=;|$)/)?.[1]
      if (route !== 'login' && (!session || !await rpc('session', { session, passwordHash }))) return failure('unauthenticated')
      const checked = validate(route, body)
      if (checked.error) return invalid(checked.error)
      const input = checked.input
      const cookie = (value, age) => `wedding_admin=${value}; Path=/api/admin; HttpOnly${secure ? '; Secure' : ''}; SameSite=Lax; Max-Age=${age}`
      if (route === 'login') {
        const valid = await verifyPassword(input.password, passwordHash)
        const newSession = makeToken()
        const result = await rpc('login', { valid, session: newSession, passwordHash })
        if (result?.status === 'limited') return failure('login_limited')
        if (result?.status !== 'ok') return failure('invalid_password')
        return json({ loggedIn: true }, 200, { 'Set-Cookie': cookie(newSession, 86400) })
      }
      if (route === 'logout') {
        await rpc('logout', { session })
        return json({ loggedOut: true }, 200, { 'Set-Cookie': cookie('', 0) })
      }
      if (route === 'dashboard') return json(await rpc('dashboard', {}))
      let code
      if (route === 'guest-create' || route === 'guest-code') input.code = code = makeCode()
      const result = await rpc(route, input)
      if (route === 'group-create') return result ? json({ group: result }, 201) : failure('group_name_taken')
      if (route === 'guest-active' || route === 'guest-sent') return result ? json({ saved: true }) : failure('guest_missing')
      if (route === 'deadline') return json({ saved: true })
      if (result?.status === 'ok') {
        if (code) return json({ guest: result.guest, accessCode: `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}` }, route === 'guest-create' ? 201 : 200)
        return json({ saved: true })
      }
      const mapping = {
        'guest-create': { exists: 'guest_exists', duplicate: 'duplicate_name', group_missing: 'group_missing' },
        'guest-update': { missing: 'guest_missing', group_missing: 'group_missing', duplicate: 'duplicate_name', quota: 'quota_below_rsvp' },
        'guest-delete': { missing: 'guest_missing', active: 'guest_still_active' },
        'guest-code': { missing: 'guest_missing', conflict: 'code_conflict' },
        'guest-rsvp': { missing: 'guest_missing', inactive: 'guest_inactive', conflict: 'rsvp_conflict', quota: 'over_quota' },
        'group-update': { missing: 'group_missing', taken: 'group_name_taken' }
      }
      const err = mapping[route]?.[result?.status]
      if (!err) return failure('unavailable')
      return failure(err, err === 'rsvp_conflict' ? { rsvp: result.rsvp } : {}, route === 'group-update' && err === 'group_missing' ? 404 : errors[err][0])
    } catch {
      return failure('unavailable')
    }
  }
}
