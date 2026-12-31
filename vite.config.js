import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { validateRsvp, insertSql, rsvpValues } from './server/validation.js'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { createInvitationApi, productionDetails } from './server/invitations.js'
import { createAdminApi } from './server/admin.js'
import { createDevApi } from './server/dev-api.js'
import { createInvitationRpc, createAdminRpc } from './server/database.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['DATABASE_', 'ADMIN_', 'INVITATION_'])
  const handle = createInvitationApi({
    rpc: createInvitationRpc(env.DATABASE_URL),
    readDetails: () => productionDetails(env),
    secure: false
  })
  return {
  plugins: [vue(), {
    name: 'admin-asset-graph',
    generateBundle(_, bundle) {
      const chunks = Object.fromEntries(Object.values(bundle).filter(item => item.type === 'chunk').map(item => [item.fileName, {
        imports: [...item.imports, ...item.dynamicImports],
        admin: Object.keys(item.modules).some(id => /\/src\/(?:views\/AdminView\.vue|components\/(?:GuestDetail|GuestImport|AttendanceSummary|SidePanel)\.vue|lib\/(?:admin-store|guest-file)\.js)(?:\?|$)/.test(id))
      }]))
      this.emitFile({ type: 'asset', fileName: 'asset-graph.json', source: JSON.stringify(chunks) })
    }
  }, {
    name: 'local-rsvp',
    async configureServer(server) {
      server.middlewares.use('/api/invitation', createDevApi(handle))
      server.middlewares.use('/api/admin', createDevApi(createAdminApi({ rpc: createAdminRpc(env.DATABASE_URL), passwordHash: env.ADMIN_PASSWORD_HASH, secure: false })))
      const { DatabaseSync } = await import('node:sqlite')
      mkdirSync('.local', { recursive: true })
      const db = new DatabaseSync('.local/rsvp.sqlite')
      db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)')
      for (const name of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
        if (!db.prepare('SELECT name FROM _migrations WHERE name = ?').get(name)) { db.exec(readFileSync(`drizzle/${name}`, 'utf8')); db.prepare('INSERT INTO _migrations VALUES (?)').run(name) }
      }
      server.httpServer?.once('close', () => db.close())
      server.middlewares.use('/api/rsvp', async (req, res) => {
        res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store')
        if (req.method !== 'POST') { res.statusCode = 405; res.end('{"error":"Method not allowed"}'); return }
        if (req.headers.origin !== `http://${req.headers.host}`) { res.statusCode = 403; res.end('{"error":"Origin not allowed"}'); return }
        try { let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 8192) throw new Error('Request too large') }; const data = validateRsvp(JSON.parse(raw)); db.prepare(insertSql).run(...rsvpValues(data)); res.statusCode = 201; res.end(JSON.stringify({ saved: true, id: data.id })) }
        catch { res.statusCode = 400; res.end('{"error":"Invalid RSVP"}') }
      })
    }
  }],
  build: { outDir: 'dist/client', rollupOptions: { input: { index: 'index.html', admin: 'admin.html' } } }
  }
})
