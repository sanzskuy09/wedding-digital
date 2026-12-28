import { sendInvitationResponse } from './invitations.js'

export function createDevApi(handle) {
  return async (req, res) => {
    const { searchParams } = new URL(req.url, 'http://localhost')
    const query = {}
    for (const key of searchParams.keys()) {
      const values = searchParams.getAll(key)
      query[key] = values.length === 1 ? values[0] : values
    }
    let body
    if (req.method === 'POST') {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size <= 8192) chunks.push(chunk)
      }
      body = size > 8192 ? ' '.repeat(8193) : Buffer.concat(chunks).toString('utf8')
    }
    await sendInvitationResponse(await handle({ method: req.method, headers: req.headers, body, query }), res)
  }
}
