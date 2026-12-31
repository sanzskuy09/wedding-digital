import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { createInvitationApi, productionDetails } from './invitations.js'
import { createAdminApi } from './admin.js'
import { createInvitationRpc, createAdminRpc } from './database.js'
import { createDevApi } from './dev-api.js'

const root = resolve('dist/client')
const invitation = createDevApi(createInvitationApi({ rpc: createInvitationRpc(process.env.DATABASE_URL), readDetails: productionDetails }))
const admin = createDevApi(createAdminApi({ rpc: createAdminRpc(process.env.DATABASE_URL), passwordHash: process.env.ADMIN_PASSWORD_HASH }))
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.m4a': 'audio/mp4' }

createServer(async (req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/api/invitation') return await invitation(req, res)
    if (url.pathname === '/api/admin') return await admin(req, res)
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end() }
    const file = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)))
    if (!file.startsWith(root + sep)) { res.writeHead(404); return res.end() }
    const contents = await readFile(file)
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    if (extname(file) === '.m4a') {
      res.setHeader('Accept-Ranges', 'bytes')
      if (req.headers.range) {
        const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range)
        const start = match ? Number(match[1]) : -1
        const end = match && match[2] ? Math.min(Number(match[2]), contents.length - 1) : contents.length - 1
        if (!match || start >= contents.length || end < start) { res.writeHead(416, { 'Content-Range': `bytes */${contents.length}` }); return res.end() }
        res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${contents.length}`, 'Content-Length': end - start + 1 })
        return res.end(req.method === 'HEAD' ? undefined : contents.subarray(start, end + 1))
      }
    }
    res.end(req.method === 'HEAD' ? undefined : contents)
  } catch {
    if (!res.headersSent) res.writeHead(404)
    res.end()
  }
}).listen(Number(process.env.PORT || 3000), '0.0.0.0')
