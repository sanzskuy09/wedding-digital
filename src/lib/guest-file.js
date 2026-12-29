const maxGuests = 500

export function parseCsv(text) {
  const firstLine = text.split(/\r?\n/, 1)[0]
  const separator = [';', '\t', ','].reduce((best, s) => firstLine.split(s).length > firstLine.split(best).length ? s : best)
  const rows = [['']]
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i], row = rows.at(-1)
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char
      else if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++ }
      else quoted = false
    } else if (char === '"' && !row.at(-1)) quoted = true
    else if (char === separator) row.push('')
    else if (char === '\n' || char === '\r') { if (char === '\r' && text[i + 1] === '\n') i++; rows.push(['']) }
    else row[row.length - 1] += char
  }
  return rows
}

async function unzip(buffer) {
  const view = new DataView(buffer), text = new TextDecoder()
  let end = buffer.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  const files = new Map()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const nameLength = view.getUint16(at + 28, true), header = view.getUint32(at + 42, true)
    files.set(text.decode(new Uint8Array(buffer, at + 46, nameLength)), {
      method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true),
      start: header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true)
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return async name => {
    const entry = files.get(name)
    if (!entry) return ''
    const data = new Blob([new Uint8Array(buffer, entry.start, entry.size)])
    return new Response(entry.method ? data.stream().pipeThrough(new DecompressionStream('deflate-raw')) : data).text()
  }
}

const elements = (xml, tag) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g'))].map(m => ({ attributes: m[1], content: m[2] || '' }))
const attribute = (attributes, name) => attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1]
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = text => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => name ? entities[name] ?? all : String.fromCodePoint(hex ? parseInt(hex, 16) : number))
// rPh berisi cara baca huruf Jepang, bukan isi sel.
const plain = xml => decode(elements(xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map(t => t.content).join(''))

// shortcut: hanya membaca teks dan angka di sheet pertama, ganti ke pustaka Excel bila butuh tanggal atau berkas .xls
export async function parseXlsx(buffer) {
  const read = await unzip(buffer)
  const id = attribute(elements(await read('xl/workbook.xml'), 'sheet')[0].attributes, 'r:id')
  const target = attribute(elements(await read('xl/_rels/workbook.xml.rels'), 'Relationship').find(r => attribute(r.attributes, 'Id') === id).attributes, 'Target')
  const sheet = await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
  if (!sheet) throw new Error('Sheet not found')
  const shared = elements(await read('xl/sharedStrings.xml'), 'si').map(si => plain(si.content))
  const rows = []
  for (const row of elements(sheet, 'row')) {
    const cells = []
    for (const { attributes, content } of elements(row.content, 'c')) {
      const letters = attribute(attributes, 'r')?.match(/^[A-Z]+/)?.[0]
      const column = letters ? [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 : cells.length
      const type = attribute(attributes, 't'), value = elements(content, 'v')[0]?.content ?? ''
      cells[column] = type === 's' ? shared[value] : type === 'inlineStr' ? plain(content) : decode(value)
    }
    rows[(Number(attribute(row.attributes, 'r')) || rows.length + 1) - 1] = cells
  }
  return rows
}

export function toGuests(rows) {
  const clean = cell => String(cell ?? '').replace(/\s+/g, ' ').trim()
  const table = Array.from(rows, (cells, index) => ({ line: index + 1, cells: Array.from(cells || [], clean) })).filter(row => row.cells.some(Boolean))
  const header = (table.shift()?.cells || []).map(cell => cell.toLowerCase())
  const [name, quota, group] = ['nama', 'kuota', 'kelompok'].map(title => header.indexOf(title))
  if (name < 0) throw new Error('Kolom "Nama" tidak ditemukan. Baris pertama harus berisi judul kolom: Nama, Kuota, Kelompok.')
  if (!table.length) throw new Error('Berkas ini belum berisi tamu.')
  if (table.length > maxGuests) throw new Error(`Maksimal ${maxGuests} tamu per berkas. Bagi menjadi beberapa berkas.`)
  const guests = [], errors = []
  for (const { line, cells } of table) {
    const guest = { id: crypto.randomUUID(), name: cells[name] || '', quota: Number(cells[quota] || 1), group: cells[group] || '', status: '', link: '', code: '' }
    if (!guest.name || [...guest.name].length > 100) errors.push(`Baris ${line}: nama harus diisi, maksimal 100 karakter.`)
    if (![1, 2, 3].includes(guest.quota)) errors.push(`Baris ${line}: kuota harus 1 sampai 3.`)
    if ([...guest.group].length > 50) errors.push(`Baris ${line}: nama kelompok maksimal 50 karakter.`)
    guests.push(guest)
  }
  return { guests, errors }
}

export async function readGuestFile(file) {
  const buffer = await file.arrayBuffer()
  if (/\.xlsx$/i.test(file.name)) {
    let rows
    try { rows = await parseXlsx(buffer) } catch { throw new Error('Berkas Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx tanpa password, atau sebagai CSV.') }
    return toGuests(rows)
  }
  if (!/\.csv$/i.test(file.name)) throw new Error('Pilih berkas .xlsx atau .csv. Berkas .xls lama perlu disimpan ulang sebagai .xlsx.')
  let text
  // Excel di Windows bisa menyimpan CSV tanpa UTF-8.
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer) } catch { text = new TextDecoder('windows-1252').decode(buffer) }
  return toGuests(parseCsv(text))
}

export function toCsv(rows, separator = ',') {
  // Tanda petik mencegah Excel menjalankan nama yang diawali = + - @ sebagai rumus.
  return `\uFEFF${rows.map(row => row.map(cell => `"${String(cell).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`).join(separator)).join('\r\n')}\r\n`
}
