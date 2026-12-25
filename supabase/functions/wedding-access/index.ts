const databaseUrl = Deno.env.get('SUPABASE_URL')
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
const databaseKey = secretKeys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const sessionPattern = /^[a-f0-9]{64}$/
const linkPattern = /^[a-f0-9]{32}$/
const codePattern = /^[0-9A-HJKMNP-TV-Z]{12}$/
const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply(null, 405)
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return reply(null, 415)
  try {
    const raw = await request.text()
    if (new TextEncoder().encode(raw).length > 8192) return reply(null, 413)
    const { action, invite, code, session, attendance, guests, message } = JSON.parse(raw)
    if (typeof invite !== 'string' || !linkPattern.test(invite)) return reply({ status: 'denied' })
    if (typeof session !== 'string' || !sessionPattern.test(session)) return reply({ status: 'denied' })
    const args: Record<string, unknown> = {
      p_link: invite,
      p_session_hash: hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session))))
    }
    let rpc: string
    if (action === 'unlock') {
      if (typeof code !== 'string' || !codePattern.test(code)) return reply({ status: 'denied' })
      rpc = 'wedding_unlock'
      args.p_code = code
    } else if (action === 'guest') {
      rpc = 'wedding_guest'
    } else if (action === 'rsvp') {
      if (!['yes', 'no'].includes(attendance) || !Number.isInteger(guests) || guests < 0 || guests > 3
        || typeof message !== 'string' || message.length > 1000) return reply({ status: 'invalid' })
      rpc = 'wedding_save_rsvp'
      Object.assign(args, { p_attendance: attendance, p_guests: guests, p_message: message })
    } else {
      return reply(null, 400)
    }
    if (!databaseUrl || !databaseKey) return reply(null, 503)
    const headers = new Headers({ apikey: databaseKey, 'Content-Type': 'application/json' })
    if (!databaseKey.startsWith('sb_secret_')) headers.set('Authorization', `Bearer ${databaseKey}`)
    const result = await fetch(`${databaseUrl}/rest/v1/rpc/${rpc}`, {
      method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(8000)
    })
    if (!result.ok) return reply(null, 503)
    return reply(await result.json())
  } catch {
    return reply(null, 503)
  }
})
