import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { parseCsv, readGuestFile, toCsv, toGuests } from '../src/lib/guest-file.js'
import { createAdminStore } from '../src/lib/admin-store.js'
import { verifyPassword } from '../server/password.js'

const pick = ({ name, quota, group }) => [name, quota, group]
const csv = (text, name = 'tamu.csv') => new File([text], name)

function zip(files) {
  const parts = [], central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(content), label = Buffer.from(name)
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt16LE(label.length, 26)
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt16LE(label.length, 28); entry.writeUInt32LE(offset, 42)
    parts.push(local, label, data); central.push(entry, label); offset += 30 + label.length + data.length
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, directory, end])
}

test('CSV koma, titik koma, tanda kutip, dan BOM terbaca', async () => {
  assert.deepEqual(parseCsv('a,"b ""x"", c"\r\nd,e'), [['a', 'b "x", c'], ['d', 'e']])
  const { guests, errors } = await readGuestFile(csv('\uFEFFKelompok;NAMA;Kuota\r\nKeluarga; Budi  & Ani ;2\r\n;Citra;\r\n\r\n'))
  assert.deepEqual(errors, [])
  assert.deepEqual(guests.map(pick), [['Budi & Ani', 2, 'Keluarga'], ['Citra', 1, '']])
  assert.notEqual(guests[0].id, guests[1].id)
  assert.equal((await readGuestFile(csv(Buffer.from('Nama\nJos\xe9', 'latin1')))).guests[0].name, 'José')
})

test('Excel membaca sheet pertama menurut workbook, sel kosong, dan teks berformat', async () => {
  const file = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Tamu" sheetId="2" r:id="rId2"/><sheet name="Lain" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Nama</t></si><si/><si><r><t>Budi </t></r><r><t xml:space="preserve">&amp; Ani</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet/>',
    'xl/worksheets/sheet2.xml': '<worksheet><cols><col min="1"/></cols><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"/><c r="C1" t="inlineStr"><is><t>Kuota</t></is></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>3</v></c></row><row r="4"><c r="A4" t="str"><v>Citra</v></c><c r="C4"><v>9</v></c></row></sheetData></worksheet>'
  })
  const { guests, errors } = await readGuestFile(csv(file, 'tamu.XLSX'))
  assert.deepEqual(guests.map(pick), [['Budi & Ani', 3, ''], ['Citra', 9, '']])
  assert.deepEqual(errors, ['Baris 4: kuota harus 1 sampai 3.'])
})

test('berkas yang tidak sesuai ditolak dengan alasan', async () => {
  await assert.rejects(readGuestFile(csv('bukan zip', 'a.xlsx')), /tidak bisa dibaca/)
  await assert.rejects(readGuestFile(csv('x', 'a.xls')), /\.xlsx/)
  await assert.rejects(readGuestFile(csv('Tamu\nBudi')), /Kolom "Nama"/)
  assert.throws(() => toGuests([['Nama']]), /belum berisi/)
  assert.throws(() => toGuests([['Nama'], ...Array(501).fill(['Budi'])]), /Maksimal 500/)
  assert.equal(toGuests([['Nama', 'Kuota'], ['', '2'], ['Budi', '2 orang']]).errors.length, 2)
})

test('berkas unduhan aman dibuka di Excel dan bisa dibaca kembali', () => {
  assert.deepEqual(parseCsv(toCsv([['=1+1', 'a "b"; c']], ';').slice(1))[0], ["'=1+1", 'a "b"; c'])
})

test('impor membuat kelompok sekali, melewati nama ganda, dan mengulang respons hilang dengan id sama', async () => {
  const names = [], ids = new Set(), calls = []
  let loads = 0, lose = true, down = false
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status })
  const store = createAdminStore({ fetch: async (url, options) => {
    const route = url.split('=')[1], body = options.body && JSON.parse(options.body)
    calls.push(route)
    if (route === 'dashboard') { loads++; return reply({ guests: [], groups: [{ id: 'g1', name: 'Keluarga' }] }) }
    if (route === 'group-create') return reply({ group: { id: 'g2', name: body.name } }, 201)
    if (down) return reply({ code: 'unauthenticated', error: 'Sesi berakhir. Masuk lagi.' }, 401)
    if (ids.has(body.id)) return reply({ code: 'guest_exists' }, 409)
    if (names.includes(body.name) && !body.allowDuplicate) return reply({ code: 'duplicate_name' }, 409)
    names.push(body.name); ids.add(body.id)
    if (body.name === 'Putus' && lose) { lose = false; throw new Error('offline') }
    return reply({ guest: { id: body.id, link: `link-${body.groupId}` }, accessCode: `KODE-${ids.size}` }, 201)
  } })
  await store.load()
  const { guests } = toGuests([['Nama', 'Kelompok'], ['Budi', 'keluarga'], ['Ani', 'Teman'], ['Budi', 'teman'], ['Putus', '']])
  assert.equal((await store.importGuests(guests)).ok, true)
  assert.deepEqual(guests.map(guest => guest.status), ['saved', 'saved', 'duplicate', 'no_code'])
  assert.deepEqual(guests.slice(0, 2).map(guest => [guest.link, guest.code]), [['link-g1', 'KODE-1'], ['link-g2', 'KODE-2']])
  assert.equal(calls.filter(route => route === 'group-create').length, 1)
  assert.equal(loads, 2)
  await store.importGuests(guests, true)
  assert.equal(guests[2].status, 'saved')
  assert.equal(names.length, 4)

  down = true
  const more = toGuests([['Nama'], ['Baru']]).guests
  assert.equal((await store.importGuests(more)).code, 'unauthenticated')
  assert.equal(more[0].status, '')
  assert.equal(store.state.view, 'dashboard')
})

test('seeder admin menyimpan hash, mempertahankan isi lain, dan menolak password pendek', async () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'seed-')), 'env')
  const seed = input => spawnSync(process.execPath, ['scripts/seed-admin.mjs', file], { input, encoding: 'utf8' })
  const saved = () => readFileSync(file, 'utf8').match(/^ADMIN_PASSWORD_HASH=(.+)$/m)[1]
  assert.equal(seed('\n').status, 1)
  writeFileSync(file, 'DATABASE_URL=contoh')
  const random = seed('\n')
  assert.equal(random.status, 0)
  assert.equal(await verifyPassword(random.stdout.match(/Password admin: (\S+)/)[1], saved()), true)
  assert.equal(seed('kata sandi saya\n').status, 0)
  assert.equal(await verifyPassword('kata sandi saya', saved()), true)
  const before = readFileSync(file, 'utf8')
  assert.match(before, /^DATABASE_URL=contoh\nADMIN_PASSWORD_HASH=\S+\n$/)
  assert.equal(seed('pendek\n').status, 1)
  assert.equal(readFileSync(file, 'utf8'), before)
})
