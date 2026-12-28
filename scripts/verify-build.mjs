import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import worker from '../dist/server/index.js'
assert.equal(typeof worker.fetch, 'function')
const files = []
function collect(dir, prefix = '') { for (const entry of readdirSync(dir, { withFileTypes: true })) { const file = path.join(dir, entry.name), url = prefix + '/' + entry.name; if (entry.isDirectory()) collect(file, url); else files.push([file, url]) } }
collect('dist/client')
for (const [file, url] of files) {
  const response = await worker.fetch(new Request('https://wedding.example' + url), {})
  assert.equal(response.status, 200, url)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(file), url)
}

const adminEntry = files.find(([, url]) => url === '/admin.html')
assert.ok(adminEntry, 'Halaman admin tidak ditemukan')
const indexHtml = readFileSync('dist/client/index.html', 'utf8')
const adminHtml = readFileSync(adminEntry[0], 'utf8')
const assets = html => [...html.matchAll(/(?:src|href)="([^"?]+\.(?:js|css))"/g)].map(match => match[1])
const adminOnly = assets(adminHtml).filter(asset => /\/admin-[^/]+\.(?:js|css)$/.test(asset))
assert.ok(adminOnly.length > 0, 'Aset admin tidak ditemukan')
for (const asset of adminOnly) assert.ok(!indexHtml.includes(asset), `Entri tamu merujuk aset khusus admin: ${asset}`)
const graph = JSON.parse(readFileSync('dist/client/asset-graph.json', 'utf8'))
const pending = assets(indexHtml).filter(asset => asset.endsWith('.js')).map(asset => asset.replace(/^\//, ''))
const visited = new Set()
while (pending.length) {
  const asset = pending.pop()
  if (visited.has(asset)) continue
  visited.add(asset)
  const chunk = graph[asset]
  assert.ok(chunk, `Graf aset tamu tidak memuat ${asset}`)
  assert.equal(chunk.admin, false, `Entri tamu memuat kode khusus admin: ${asset}`)
  pending.push(...chunk.imports)
}

for (const [file] of files) {
  const content = readFileSync(file)
  for (const secret of ['ADMIN_PASSWORD_HASH', 'DATABASE_URL', 'postgres://']) assert.equal(content.includes(secret), false, `${file} memuat ${secret}`)
}

assert.match(await (await worker.fetch(new Request('https://wedding.example/'), {})).text(), /Ihsan &amp; Syifa|Ihsan & Syifa/)
assert.equal((await worker.fetch(new Request('https://wedding.example/missing.png'), {})).status, 404)
console.log(`Verified Worker entrypoint and all ${files.length} production assets.`)
