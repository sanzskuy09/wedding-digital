# Migrasi Supabase ke Postgres Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplikasi undangan membaca dan menulis langsung ke Postgres lewat `DATABASE_URL`, tanpa Supabase Edge Function.

**Architecture:** Sekarang alurnya `api/invitation.js` → `invitationRpc` (HTTP) → Edge Function → fungsi SQL `wedding_*`. Edge Function dan HTTP dihapus dari alur: `server/database.js` memanggil fungsi SQL yang sama lewat `pg`. Aturan kode akses, sesi, kuota, dan pembatasan percobaan tetap di fungsi SQL, sehingga frontend dan `createInvitationApi` tidak berubah.

**Tech Stack:** Node 22.13+, `pg` ^8.23, PostgreSQL 18, Vite 7, Vercel Functions, Kiri (perintahnya sama dengan Docker).

**Spec:** Permintaan pemilik: "migrasi dari Supabase jadi Postgres; buatkan connection baru untuk tabel yang dibutuhkan project ini; pakai container terpisah di Kiri; data Supabase tidak perlu dipindah karena project ini baru." Tidak ada dokumen spec terpisah.

## Keputusan

| Hal | Keputusan |
| :-- | :-- |
| Server | Container baru `wedding-postgres`, image `postgres:18`, `127.0.0.1:55434` |
| Penyimpanan | Volume `wedding-postgres-data`; tetap ada walau container dihapus |
| Database baru | `wedding` (data undangan) dan `wedding_test` (dihapus-isi oleh test) |
| Role baru | `wedding_app`, bukan superuser, pemilik kedua database |
| Tabel | `rsvps`, `wedding_invitations`, `wedding_sessions` |
| Data | Mulai kosong; tidak ada data yang dipindah dari Supabase |

## Global Constraints

- Semua perintah dijalankan dari folder `invitation/`, di branch baru `feature/postgres`.
- **Jangan `git push` atau deploy** sebelum bagian "Produksi" selesai: Vercel tidak bisa menjangkau `127.0.0.1` di laptop, jadi situs yang sekarang online akan error 503.
- Jangan menyentuh container dan volume project lain (`travel-raha-*`, `raha-test-postgres`).
- Password hanya di `.env.local` (sudah di-gitignore). Repo ini publik: jangan commit password, dump, atau nama tamu.
- Jangan menghapus apa pun di Supabase. Folder `supabase/` tetap disimpan selama produksi masih memakainya.
- Commit hanya file yang disebut di tiap task (`.claude/`, `.mcp.json`, `skills-lock.json` bukan bagian dari pekerjaan ini).

## Review Focus

- `DATABASE_URL` kosong: harus error. Bawaan `pg` diam-diam mencoba Postgres di `localhost:5432`, dan di laptop ini memang ada Postgres Homebrew di sana. (Task 2)
- Koneksi idle diputus karena container restart: proses tidak crash dan permintaan berikutnya berhasil. (Task 2)
- Postgres mati: permintaan gagal cepat sehingga tamu melihat pesan 503, bukan menunggu terus. (Task 2)
- `TEST_DATABASE_URL` salah diisi database asli: test menolak jalan sebelum menghapus apa pun. (Task 2)
- Container dihapus lalu dibuat ulang: data undangan tetap ada di volume. (Task 1)

---

### Task 1: Database dan skema

**Files:**
- Create: `db/postgres.sql`
- Create: `.env.local` (tidak di-commit)

**Interfaces:**
- Produces: env `DATABASE_URL`, `TEST_DATABASE_URL`; fungsi `public.wedding_issue_invitation(text, integer)`, `public.wedding_unlock(text, text, text)`, `public.wedding_guest(text, text)`, `public.wedding_save_rsvp(text, text, text, integer, text)`.

- [ ] **Step 1: Buat branch, container, role, database, dan `.env.local`**

```bash
git switch -c feature/postgres
test ! -e .env.local || { echo ".env.local sudah ada, gabungkan manual"; exit 1; }
kiri run -d --name wedding-postgres --restart unless-stopped \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" \
  -p 127.0.0.1:55434:5432 -v wedding-postgres-data:/var/lib/postgresql postgres:18
until kiri exec wedding-postgres pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done
PW=$(openssl rand -hex 24)
kiri exec -i wedding-postgres psql -U postgres -v ON_ERROR_STOP=1 <<SQL
create role wedding_app login password '$PW';
create database wedding owner wedding_app;
create database wedding_test owner wedding_app;
revoke connect on database wedding, wedding_test from public;
SQL
( umask 077; printf 'DATABASE_URL=postgres://wedding_app:%s@127.0.0.1:55434/wedding\nTEST_DATABASE_URL=postgres://wedding_app:%s@127.0.0.1:55434/wedding_test\n' "$PW" "$PW" > .env.local )
```

Expected: `CREATE ROLE`, `CREATE DATABASE` dua kali, `REVOKE`. Password superuser sengaja tidak disimpan; perintah admin dijalankan lewat `kiri exec wedding-postgres psql -U postgres`. Volume harus dipasang di `/var/lib/postgresql` (bukan `…/data` seperti image versi 17 ke bawah).

- [ ] **Step 2: Buat `db/postgres.sql`**

Gabungkan `supabase/schema.sql` lalu `supabase/guest-access.sql`, diapit `begin;` dan `commit;`. Salin tabel, constraint, index, dan isi fungsi apa adanya. Buang hanya yang khusus Supabase (role `anon`, `authenticated`, `service_role` tidak ada di Postgres biasa):
semua pernyataan `revoke`, `grant`, `alter table … enable row level security`, dan `create policy rsvps_submit`, beserta komentar yang menjelaskannya.

- [ ] **Step 3: Terapkan dan periksa**

```bash
set -a; . ./.env.local; set +a
grep -niE 'anon|authenticated|service_role|row level|create policy' db/postgres.sql   # tidak ada hasil
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/postgres.sql
psql "$DATABASE_URL" -c '\dt' -c '\df wedding_*'
```

Expected: 3 tabel dan 4 fungsi, semuanya di skema `public`.

- [ ] **Step 4: Pastikan data bertahan saat container dibuat ulang**

```bash
kiri rm -f wedding-postgres
kiri run -d --name wedding-postgres --restart unless-stopped \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" \
  -p 127.0.0.1:55434:5432 -v wedding-postgres-data:/var/lib/postgresql postgres:18
until kiri exec wedding-postgres pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done
psql "$DATABASE_URL" -c '\dt'
```

Expected: ketiga tabel masih ada.

- [ ] **Step 5: Commit**

```bash
git add db/postgres.sql && git commit -m "feat: add plain Postgres schema for invitations"
```

### Task 2: Koneksi aplikasi

**Files:**
- Create: `server/database.js`
- Create: `tests/database.test.mjs`
- Modify: `server/invitations.js` (hapus `invitationRpc`)
- Modify: `api/invitation.js`, `vite.config.js`, `package.json`, `package-lock.json`

**Interfaces:**
- Consumes: Task 1.
- Produces: `createInvitationRpc(connectionString: string | undefined): (action: 'unlock' | 'guest' | 'rsvp', input: object) => Promise<object | null>`. Bentuk `input` dan hasil sama dengan `invitationRpc` lama.

- [ ] **Step 1: `npm install pg`** (masuk ke `dependencies`, karena dipakai Vercel Function)

- [ ] **Step 2: Tulis `tests/database.test.mjs`**

```js
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { createInvitationRpc } from '../server/database.js'

const url = process.env.TEST_DATABASE_URL
const skip = url ? false : 'TEST_DATABASE_URL belum diisi'
const session = 'b'.repeat(64)
let admin, rpc

before(async () => {
  if (!url) return
  assert.match(new URL(url).pathname, /_test$/, 'Test menghapus isi database; gunakan database *_test')
  admin = new pg.Client({ connectionString: url })
  await admin.connect()
  await admin.query('drop schema public cascade; create schema public')
  await admin.query(await readFile(new URL('../db/postgres.sql', import.meta.url), 'utf8'))
  rpc = createInvitationRpc(url)
})
after(() => admin?.end())

async function issue() {
  const { rows: [row] } = await admin.query('select * from public.wedding_issue_invitation($1, $2)', ['Aziz & Partner', 2])
  return { invite: row.invite_link, code: row.access_code.replaceAll('-', '') }
}

test('tanpa DATABASE_URL rpc gagal, bukan memakai Postgres bawaan', async () => {
  await assert.rejects(createInvitationRpc(undefined)('guest', { invite: 'a', session }), /DATABASE_URL/)
})

test('Postgres mati memberi error dalam batas waktu', { timeout: 7000 }, async () => {
  await assert.rejects(createInvitationRpc('postgres://x:x@127.0.0.1:1/x')('guest', { invite: 'a', session }))
})

test('kode membuka undangan, kuota ditegakkan, dan RSVP bisa diperbarui', { skip }, async () => {
  const { invite, code } = await issue()
  assert.equal(await rpc('guest', { invite, session }), null)
  assert.deepEqual(await rpc('unlock', { invite, code: 'ZZZZZZZZZZZZ', session }), { status: 'denied' })
  assert.deepEqual(await rpc('unlock', { invite, code, session }), { status: 'ok' })
  assert.deepEqual(await rpc('rsvp', { invite, session, attendance: 'yes', guests: 3, message: '' }), { status: 'quota' })
  assert.deepEqual(await rpc('rsvp', { invite, session, attendance: 'yes', guests: 2, message: 'Hadir' }), { status: 'ok' })
  assert.deepEqual(await rpc('rsvp', { invite, session, attendance: 'no', guests: 0, message: 'Maaf' }), { status: 'ok' })
  assert.deepEqual(await rpc('guest', { invite, session }), {
    name: 'Aziz & Partner', quota: 2, rsvp: { attendance: 'no', guests: 0, message: 'Maaf' }
  })
  const { rows } = await admin.query('select token_hash from public.wedding_sessions')
  assert.ok(rows.every((row) => row.token_hash !== session), 'Token sesi harus disimpan sebagai hash')
})

test('lima kode salah membatasi percobaan berikutnya', { skip }, async () => {
  const { invite, code } = await issue()
  for (let i = 0; i < 5; i++) await rpc('unlock', { invite, code: 'ZZZZZZZZZZZZ', session: 'c'.repeat(64) })
  assert.deepEqual(await rpc('unlock', { invite, code, session: 'c'.repeat(64) }), { status: 'limited' })
})

test('rpc pulih setelah koneksi idle diputus server', { skip }, async () => {
  const { invite } = await issue()
  await rpc('guest', { invite, session })
  await admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()')
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(await rpc('guest', { invite, session }), null)
})
```

- [ ] **Step 3: Pastikan gagal**

Run: `node --env-file=.env.local --test tests/database.test.mjs`
Expected: FAIL, `Cannot find module …/server/database.js`.

- [ ] **Step 4: Implementasikan `createInvitationRpc` di `server/database.js`**

- Connection string kosong: rpc melempar `Error('DATABASE_URL is not configured')` saat dipanggil, bukan saat dibuat (`vite build` juga memuat konfigurasi ini).
- Satu `pg.Pool` per pemanggilan `createInvitationRpc`: `max: 3`, `connectionTimeoutMillis: 5000`, `query_timeout: 8000`, `allowExitOnIdle: true`.
- Pasang `pool.on('error', …)` yang mencatat `error.message`; tanpa itu, koneksi idle yang putus mematikan proses.
- `session` di-hash SHA-256 hex sebelum dikirim (sebelumnya tugas Edge Function). Hasil diambil dari kolom `result`.

| action | query | parameter |
| :-- | :-- | :-- |
| `unlock` | `select public.wedding_unlock($1, $2, $3) as result` | invite, code, hash |
| `guest` | `select public.wedding_guest($1, $2) as result` | invite, hash |
| `rsvp` | `select public.wedding_save_rsvp($1, $2, $3, $4, $5) as result` | invite, hash, attendance, guests, message |

- [ ] **Step 5: Sambungkan**

- `api/invitation.js`: `rpc: createInvitationRpc(process.env.DATABASE_URL)`.
- `vite.config.js`: `loadEnv(mode, process.cwd(), 'DATABASE_')` dan `rpc: createInvitationRpc(env.DATABASE_URL)`.
- `server/invitations.js`: hapus fungsi `invitationRpc`; bagian lain tetap.

- [ ] **Step 6: Jalankan semua test dan build**

Run: `node --env-file=.env.local --test tests/*.test.mjs && npm run build`
Expected: `fail 0`, `skipped 0`, build selesai.

- [ ] **Step 7: Coba di browser**

```bash
set -a; . ./.env.local; set +a
psql "$DATABASE_URL" -c "select * from public.wedding_issue_invitation('Tamu Uji Migrasi', 2)"
npm run dev
```

Buka `<alamat dev>/?invite=<invite_link>`, masukkan kode, kirim RSVP, muat ulang. Expected: undangan terbuka, RSVP tersimpan dan muncul lagi. Lalu hapus data uji:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction <<'SQL'
create temp table uji as select id from public.wedding_invitations where name = 'Tamu Uji Migrasi';
delete from public.rsvps where invitation_id in (select id from uji);
delete from public.wedding_sessions where invitation_id in (select id from uji);
delete from public.wedding_invitations where id in (select id from uji);
SQL
```

- [ ] **Step 8: Commit**

```bash
git add server/database.js server/invitations.js tests/database.test.mjs api/invitation.js vite.config.js package.json package-lock.json
git commit -m "feat: connect invitations directly to Postgres"
```

### Task 3: Dokumentasi dan kode mati

**Files:**
- Modify: `README.md`, `.env.example`
- Delete: `server/vercel-rsvp.js`, `tests/vercel-rsvp.test.mjs`, `scripts/verify-vercel-rsvp.mjs`, `scripts/verify-supabase.mjs` (jalur RSVP lama ke Supabase; `api/rsvp.js` sudah membalas 410 dan tidak memakainya)

- [ ] **Step 1: Hapus keempat file** dengan `git rm`.

- [ ] **Step 2: `.env.example`**: ganti kedua baris `SUPABASE_*` dengan
`DATABASE_URL=postgres://wedding_app:password@127.0.0.1:55434/wedding` dan
`TEST_DATABASE_URL=postgres://wedding_app:password@127.0.0.1:55434/wedding_test`. `INVITATION_DETAILS_JSON` tetap.

- [ ] **Step 3: `README.md`**
  - Menerbitkan undangan: SQL yang sama, dijalankan dengan `psql "$DATABASE_URL"` (setelah `set -a; . ./.env.local; set +a`), bukan SQL Editor.
  - Melihat dan mengubah daftar tamu: `psql` atau aplikasi database apa pun; nama tabel dan aturan `active` tetap.
  - Konfigurasi: buat container `wedding-postgres` (perintah di Task 1), terapkan `db/postgres.sql` sekali, isi `DATABASE_URL`; langkah Edge Function dan `SUPABASE_*` dihapus.
  - Test: `node --env-file=.env.local --test tests/*.test.mjs`.
  - Catat bahwa `supabase/` hanya arsip untuk deployment lama, dan tulis bagian "Produksi" di bawah.
  - Backup: `pg_dump "$DATABASE_URL" -Fc -f <lokasi di luar repo>`.

- [ ] **Step 4: Verifikasi dan commit**

Run: `grep -rn SUPABASE_ api server scripts tests vite.config.js .env.example; node --env-file=.env.local --test tests/*.test.mjs && npm run build`
Expected: grep kosong, `fail 0`, build selesai.

```bash
git add README.md .env.example && git commit -m "docs: document Postgres setup and drop unused Supabase RSVP code"
```

---

## Produksi (keputusan pemilik, di luar task)

Sampai ini diputuskan, biarkan deployment sekarang tetap berjalan di Supabase. Kode baru hanya butuh `DATABASE_URL` yang bisa dijangkau Vercel:

1. **Postgres terkelola atau VPS**: buat database, terapkan `db/postgres.sql`, terbitkan undangan di sana, isi `DATABASE_URL` (dengan TLS) di Vercel, uji di Preview, baru Production.
2. **Sementara tetap di Supabase**: isi `DATABASE_URL` Vercel dengan Transaction pooler Supabase (port 6543). Fungsi SQL-nya sama. Uji di Preview dulu, terutama TLS.

Jangan membuka Postgres laptop ke internet untuk ini: undangan mati setiap laptop tidur, dan data tamu ikut terekspos.
