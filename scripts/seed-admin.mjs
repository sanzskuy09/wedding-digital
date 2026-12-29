import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { hashPassword } from '../server/password.js'

const file = process.argv[2] || '.env.local'
if (!existsSync(file)) { console.error(`${file} belum ada. Salin dari .env.example dan isi DATABASE_URL dulu.`); process.exit(1) }
console.log(`Password admin di ${file} akan diganti. Tekan Ctrl+C untuk batal.`)
const input = createInterface({ input: process.stdin, output: process.stdout })
const typed = await input.question('Password baru (minimal 8 karakter, kosongkan untuk dibuatkan): ')
input.close()
if (typed && typed.length < 8) { console.error('Password terlalu pendek. Tidak ada yang diubah.'); process.exit(1) }
const password = typed || randomBytes(12).toString('base64url')
const line = `ADMIN_PASSWORD_HASH=${await hashPassword(password)}`
const env = readFileSync(file, 'utf8')
const pattern = /^ADMIN_PASSWORD_HASH=.*$/gm
writeFileSync(file, pattern.test(env) ? env.replace(pattern, line) : `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`)
console.log(`\nPassword admin: ${password}\nSimpan sekarang, karena yang tersimpan hanya hash-nya.\nMasuk di /admin.html. Sesi admin lama berakhir.`)
