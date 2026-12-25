import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { invitation as sampleDetails } from './invitation-details.js'

const linkPattern = /^[a-f0-9]{32}$/
const sessionPattern = /^[a-f0-9]{64}$/
const codePattern = /^[0-9A-HJKMNP-TV-Z]{12}$/
const unavailable = 'Undangan belum bisa dimuat. Silakan coba lagi.'
const denied = 'Tautan atau kode akses tidak valid.'
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (data, status = 200, extra = {}) => Response.json(data, { status, headers: { ...headers, ...extra } })
const photoFiles = {
  couple: new URL('./private-images/couple.jpg', import.meta.url),
  moment: new URL('./private-images/moment.jpg', import.meta.url)
}

export function createInvitationApi({
  rpc,
  makeToken = () => randomBytes(32).toString('hex'),
  secure = true,
  readDetails = () => sampleDetails
}) {
  return async function handle(req) {
    const route = req.query.route
    const method = route === 'unlock' || route === 'rsvp' ? 'POST' : 'GET'
    if (!['unlock', 'rsvp', 'details', 'photo'].includes(route)) return json({ error: 'Halaman tidak ditemukan.' }, 404)
    if (req.method !== method) return json({ error: 'Metode tidak diizinkan.' }, 405, { Allow: method })

    let body = {}
    if (method === 'POST') {
      const protocol = secure ? 'https' : 'http'
      if (req.headers.origin !== `${protocol}://${req.headers.host}`) return json({ error: 'Permintaan tidak diizinkan.' }, 403)
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return json({ error: 'Format tidak valid.' }, 415)
      try {
        const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
        if (Buffer.byteLength(raw || '') > 8192) return json({ error: 'Permintaan terlalu besar.' }, 413)
        body = JSON.parse(raw)
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid body')
      } catch {
        return json({ error: 'Data tidak valid.' }, 400)
      }
    }
    const invite = method === 'POST' ? body.invite : req.query.invite
    if (typeof invite !== 'string' || !linkPattern.test(invite)) return json({ error: denied }, route === 'unlock' ? 403 : 401)
    const session = req.headers.cookie?.match(/(?:^|;\s*)wedding_session=([a-f0-9]{64})(?=;|$)/)?.[1]

    try {
      if (route === 'unlock') {
        const code = typeof body.code === 'string' ? body.code.replace(/[\s-]/g, '').toUpperCase() : ''
        if (!codePattern.test(code)) return json({ error: denied }, 403)
        const token = makeToken()
        const result = await rpc('unlock', { invite, code, session: token })
        if (result?.status === 'limited') return json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 10 menit.' }, 429)
        if (result?.status !== 'ok') return json({ error: denied }, 403)
        const cookie = `wedding_session=${token}; Path=/api; HttpOnly${secure ? '; Secure' : ''}; SameSite=Lax; Max-Age=604800`
        return json({ unlocked: true }, 200, { 'Set-Cookie': cookie })
      }
      if (!session || !sessionPattern.test(session)) return json({ error: denied }, 401)

      if (route === 'rsvp') {
        const { attendance, guests, message, website } = body
        if (website || !['yes', 'no'].includes(attendance) || !Number.isInteger(guests)
          || guests < 0 || guests > 3 || typeof message !== 'string' || message.length > 1000) {
          return json({ error: 'Konfirmasi tidak valid.' }, 400)
        }
        const result = await rpc('rsvp', { invite, session, attendance, guests: attendance === 'no' ? 0 : guests, message: message.trim() })
        if (result?.status === 'denied') return json({ error: 'Buka kembali undangan dengan kode akses.' }, 401)
        if (result?.status === 'quota') return json({ error: 'Jumlah tamu melebihi kuota undangan.' }, 400)
        if (result?.status !== 'ok') return json({ error: unavailable }, 503)
        return json({ saved: true })
      }

      const guest = await rpc('guest', { invite, session })
      if (!guest || guest.status === 'denied') return json({ error: denied }, 401)
      if (route === 'photo') {
        const photo = req.query.photo
        if (typeof photo !== 'string' || !Object.hasOwn(photoFiles, photo)) return json({ error: 'Foto tidak ditemukan.' }, 404)
        return new Response(await readFile(photoFiles[photo]), { headers: { ...headers, 'Content-Type': 'image/jpeg' } })
      }
      const invitation = readDetails()
      const photos = invitation.photos.map(({ id, ...photo }) => ({
        ...photo, src: `/api/invitation?route=photo&invite=${invite}&photo=${id}`
      }))
      return json({ guest, details: { ...invitation, photos } })
    } catch {
      return json({ error: unavailable }, 503)
    }
  }
}

export function productionDetails(env = process.env) {
  if (!env.INVITATION_DETAILS_JSON) return sampleDetails
  const details = JSON.parse(env.INVITATION_DETAILS_JSON)
  for (const key of ['date', 'dateLabel', 'city', 'venue', 'address', 'mapsUrl']) {
    if (typeof details[key] !== 'string' || !details[key].trim()) throw new Error('Incomplete invitation details')
  }
  if (!Number.isFinite(Date.parse(details.date)) || new URL(details.mapsUrl).protocol !== 'https:'
    || !details.groom?.name || !details.bride?.name || !Array.isArray(details.events) || !Array.isArray(details.gifts)) {
    throw new Error('Invalid invitation details')
  }
  return { ...details, photos: sampleDetails.photos }
}

export async function invitationRpc(action, input, env = process.env) {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = env
  if (!url || !key) throw new Error('Supabase is not configured')
  const response = await fetch(new URL('/functions/v1/wedding-access', url), {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...input }),
    signal: AbortSignal.timeout(12000)
  })
  if (!response.ok) throw new Error('Supabase invitation service unavailable')
  return response.json()
}

export async function sendInvitationResponse(response, res) {
  res.statusCode = response.status
  for (const [name, value] of response.headers) res.setHeader(name, value)
  res.end(Buffer.from(await response.arrayBuffer()))
}
