# Rencana: admin tamu dan RSVP (modul 1)

| | |
|---|---|
| Tanggal | 2026-12-28 |
| Status | Disetujui pemilik, 2026-12-28 |
| Spec | `docs/fsd/admin-tamu-rsvp.md` 1.1, `docs/erd/admin-tamu-rsvp.md` 1.1 dan `.dbml`, `docs/contracts/admin-tamu-rsvp.md` 1.0 |

Pelaksana membaca rencana ini **dan** ketiga spec. Kerjakan task berurutan, tandai langkah (`- [x]`) yang selesai. Agen tidak commit.

## 1. Tujuan

Pemilik memantau kehadiran dan mengelola tamu lewat satu dashboard, tanpa SQL (FSD 1).

**Arsitektur:** `admin.html` (entri Vite terpisah) memanggil `/api/admin?route=...`. `server/admin.js` memeriksa permintaan, sesi, dan isian, lalu memanggil fungsi SQL lewat `server/database.js`. Aturan yang perlu penguncian ada di fungsi SQL. API tamu tetap, ditambah batas waktu RSVP.

**Stack:** Vue 3, Vite 7, SCSS, `pg`, Postgres 18, `node:test`, `node:crypto` (scrypt). Tanpa dependency baru.

## 2. Ruang lingkup

**Termasuk:** seluruh FSD bagian 2, SQL perubahan skema yang aman bagi data lama, `db/postgres.sql`, API di Vercel dan server pengembangan, build dan `verify-build`, README.

**Tidak termasuk:** semua butir "Tidak termasuk" di FSD, penerapan SQL ke database `wedding`, RLS Supabase, push, dan deploy.

## 3. Batasan umum

- Teks antarmuka dan galat berbahasa Indonesia. ES module, tanpa titik koma, kutip tunggal, dua spasi.
- Query selalu berparameter. Dependency dioper lewat parameter seperti `createInvitationApi`.
- Urutan galat admin: 404, 405, 403, 415, 413, 400 (bentuk body), 401, 400 (isian), lalu 404/409/429. Body maksimal 8192 byte.
- Urutan kunci: undangan dulu, baru `wedding_settings`. Kunci diambil dalam perintah tersendiri. Jam memakai `clock_timestamp()` setelah semua kunci didapat.
- Database `wedding` tidak disentuh. Tes dan pemeriksaan browser memakai `wedding_test`.
- Isi `.env.local` dan `../secrets/` tidak dibaca atau dicetak. Nama tamu di tes hanya nama karangan.
- Jalur lama (`server/index.js`, `server/validation.js`, `drizzle/`, `supabase/`, `api/rsvp.js`) tidak diubah.
- Skema database: `db/admin-tamu-rsvp.sql` untuk database berisi, `db/postgres.sql` untuk database kosong. Setiap perubahan ditulis di keduanya.

### Keputusan rencana

- Pemilik menyetujui `/admin.html` (Q1); isian formulir dibuang saat sesi admin berakhir dan pengecualian dicatat di FSD pada Task 9 (Q2).
- Pemilik menerapkan SQL ke `wedding` dan mengisi `ADMIN_PASSWORD_HASH` nanti (Q4). Teks mengikuti Task 4, 6, dan 8 (Q5).
- `AGENTS.md` boleh diperbarui pada Task 9 (Q6). Berkas RLS Supabase tidak dibuat; README memuat peringatan (Q7).

- **Nama ganda (BR-08) diperiksa di fungsi SQL**, dengan `pg_advisory_xact_lock`. Contract bagian 1 ("Permintaan bersamaan") mewajibkan pemeriksaan keadaan data setelah penguncian, bersama penyimpanannya, dan `AGENTS.md` menempatkan operasi seperti itu di fungsi SQL. ERD bagian 4 mencatat BR-08 pada "Kode server dan layar": server tetap memutuskan responsnya, dan layar menampilkan peringatannya. ERD tidak melarang fungsi SQL.
- **Dua fungsi bantu SQL yang tidak disebut ERD:** `wedding_rsvp_closed` (satu rumus waktu tutup untuk baca dan simpan) dan `wedding_rsvp_json` (satu bentuk RSVP untuk `dashboard` dan `rsvp_conflict`). Keduanya tidak menyimpan data.

### Fokus tinjauan

Masukan yang tidak disebut spec tetapi paling mungkin mengganggu. Masing-masing punya tes.

1. Respons `dashboard` yang lambat tiba setelah keluar, atau setelah muat ulang yang lebih baru: diabaikan, data tamu tidak muncul lagi (TC-72).
2. Server menjawab 503 karena waktu habis, padahal simpanan berhasil: diperlakukan seperti respons hilang, bukan dianggap pasti gagal (TC-75).
3. Nama berisi karakter NUL, `revision` di atas batas `integer`, tanggal `0000-01-01` atau `2027-02-30`: 400, bukan 503 (TC-44).
4. Nama berisi `$&` atau `{kode}`: pesan WhatsApp tetap memuat nama itu apa adanya (TC-66).
5. `route` dikirim dua kali (menjadi array) atau bernilai `constructor`: 404, di Vercel dan server pengembangan (TC-40, TC-96).

## 4. Daftar berkas

| Berkas | Tindakan | Isi |
|---|---|---|
| `db/admin-tamu-rsvp.sql` | Buat | Perubahan skema untuk database berisi, satu transaksi |
| `db/postgres.sql` | Ubah | Hasil akhir yang sama untuk database kosong |
| `tests/fixtures/postgres-1.sql` | Buat | Salinan persis `db/postgres.sql` sebelum diubah, untuk menguji perubahan skema |
| `tests/database.test.mjs` | Ubah | Semua tes SQL. Tetap satu berkas, karena tiap berkas tes database menghapus skema yang sama |
| `server/invitations.js` | Ubah | `readPost` dan `json` diekspor, galat `rsvp_closed` |
| `tests/invitations.test.mjs` | Ubah | Tes API tamu |
| `server/database.js` | Ubah | `createAdminRpc`, berbagi pembuatan pool |
| `server/admin.js` | Buat | Route, validasi, cookie, dan respons API admin |
| `server/password.js` | Buat | Hash dan pemeriksaan password |
| `scripts/admin-password.mjs` | Buat | Mencetak hash dari password di stdin |
| `tests/admin.test.mjs` | Buat | Tes API admin dan password |
| `api/admin.js` | Buat | Vercel Function tipis |
| `server/dev-api.js` | Buat | Menerjemahkan permintaan server pengembangan ke bentuk Vercel |
| `vite.config.js` | Ubah | API admin di server pengembangan, entri build kedua |
| `.env.example` | Ubah | `ADMIN_PASSWORD_HASH=` |
| `src/lib/rsvp-deadline.js` | Buat | Tanggal batas dan waktu tutup |
| `src/lib/invitation-store.js` | Buat | Data undangan di layar tamu, muat ulang, dan simpan RSVP |
| `src/components/RsvpCard.vue` | Buat | Kartu RSVP, dipindah dari `HomeView.vue` agar bisa diuji |
| `src/views/HomeView.vue`, `src/views/InvitationGate.vue` | Ubah | Memakai kartu itu, dan memuat ulang undangan |
| `tests/rsvp-card.test.mjs` | Buat | Tes batas waktu, data undangan, dan tampilan kartu |
| `src/lib/admin.js` | Buat | Pesan WhatsApp, filter, format waktu |
| `src/lib/admin-store.js` | Buat | Keadaan dashboard dan pemanggilan API |
| `tests/admin-screen.test.mjs` | Buat | Tes kedua berkas itu dan tampilan dashboard |
| `admin.html`, `src/admin.js`, `src/views/AdminView.vue`, `src/components/GuestDetail.vue` | Buat | Halaman dashboard |
| `scripts/verify-build.mjs` | Ubah | Memeriksa entri admin |
| `README.md`, `AGENTS.md` | Ubah | Cara pakai dan perintah (lihat Q6) |

`vercel.json` dan `package.json` tidak berubah: `api/admin.js` dikenali otomatis, dan `admin.html` ikut `dist/client`.

## 5. Task

Perintah tes yang dipakai berulang, dari folder `invitation/`:

- **SQL:** `node --env-file=.env.local --test tests/database.test.mjs`. Harus `skipped 0`. Tes ini menghapus isi `wedding_test`.
- **Tanpa database:** `node --test <berkas>`.

Setiap task dimulai dengan menulis tes, melihatnya gagal karena alasan yang benar, menulis kode, lalu melihatnya lolos dengan kode keluar 0.

### Task 1: Skema, dan fungsi SQL tamu

**Berkas:** `tests/fixtures/postgres-1.sql`, `db/admin-tamu-rsvp.sql`, `db/postgres.sql`, `tests/database.test.mjs`

**Menghasilkan:**

- Tabel dan kolom persis seperti `.dbml`, dengan nama batasan bawaan Postgres dan indeks `wedding_groups_name_idx`.
- `wedding_rsvp_closed(p_deadline date, p_at timestamptz) returns boolean`
- `wedding_guest` dan `wedding_save_rsvp` dengan parameter lama. `wedding_guest` bertambah `rsvpDeadline` dan `rsvpClosed`. `wedding_save_rsvp` bertambah hasil `{"status":"closed"}`.

- [x] Salin `db/postgres.sql` ke `tests/fixtures/postgres-1.sql` sebelum mengubah apa pun.
- [x] Tulis TC-01 sampai TC-09, TC-93, dan TC-94. Perbarui `deepEqual` di `tests/database.test.mjs:44` dengan `rsvpDeadline: null, rsvpClosed: false`. TC-01 sampai TC-03 memakai `resetSchema(...berkas)`, yaitu fungsi tes yang mengosongkan skema `public` lalu menjalankan berkas SQL berurutan. `before` memakai fungsi yang sama. Setiap tes itu menyiapkan skemanya sendiri dan mengembalikan `db/postgres.sql` lewat `t.after`, sehingga tidak bergantung pada urutan.
- [x] Jalankan tes SQL. Harus gagal karena kolom dan fungsi belum ada.
- [x] Tulis `db/admin-tamu-rsvp.sql`: `begin`, `set local lock_timeout = '5s'`, tiga tabel, `insert into public.wedding_settings default values`, kolom baru, fungsi, `commit`. Fungsi yang ada memakai `create or replace`. Tanpa `if not exists`, sehingga bila dijalankan dua kali ia gagal dan tidak mengubah apa pun.
- [x] Tulis hasil yang sama di `db/postgres.sql`. `wedding_issue_invitation` dan `wedding_unlock` tidak berubah.
- [x] Jalankan tes SQL. Semua lolos.

Dua fungsi ini ditulis lengkap karena urutan kunci dan jamnya ditentukan ERD bagian 3:

```sql
create function public.wedding_rsvp_closed(p_deadline date, p_at timestamptz)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select coalesce(p_at >= (p_deadline + 1)::timestamp at time zone 'Asia/Jakarta', false);
$$;

create or replace function public.wedding_save_rsvp(p_link text, p_session_hash text, p_attendance text, p_guests integer, p_message text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  guest public.wedding_invitations%rowtype;
  deadline date;
begin
  select * into guest from public.wedding_invitations where link = p_link for update;
  if not found or not guest.active or not exists (
    select from public.wedding_sessions
    where invitation_id = guest.id and token_hash = p_session_hash
      and code_hash = guest.code_hash and expires_at > clock_timestamp()
  ) then return '{"status":"denied"}'; end if;
  select rsvp_deadline into deadline from public.wedding_settings for share;
  if public.wedding_rsvp_closed(deadline, clock_timestamp()) then return '{"status":"closed"}'; end if;
  -- pemeriksaan kuota lama tidak berubah, lalu:
  insert into public.rsvps as r (id, invitation_id, name, attendance, guests, message, updated_at)
    values (gen_random_uuid(), guest.id, guest.name, p_attendance, p_guests, btrim(p_message), clock_timestamp())
  on conflict (invitation_id) do update set
    name = excluded.name, attendance = excluded.attendance, guests = excluded.guests, message = excluded.message,
    filled_by_admin = false, revision = r.revision + 1, updated_at = excluded.updated_at;
  return '{"status":"ok"}';
end;
$$;
```

`wedding_guest` tetap satu `select`, ditambah `left join public.wedding_settings w on true` dan `wedding_rsvp_closed(w.rsvp_deadline, now())`.

| TC | Uji | Hasil |
|---|---|---|
| TC-01 | `resetSchema` dengan fixture lama, isi 1 undangan berkuota 2 dengan RSVP 3 orang, 1 RSVP tanpa undangan, dan 1 sesi. Jalankan `db/admin-tamu-rsvp.sql`. | Semua nilai kolom lama sama. Undangan: `group_id` null, `sent` false, `code_revision` 1. RSVP: `filled_by_admin` false, `revision` 1, `updated_at` null. Satu baris `wedding_settings`. Sesi lama masih membuka undangan |
| TC-02 | Ambil gambaran skema setelah `resetSchema(fixture lama, db/admin-tamu-rsvp.sql)`, lalu setelah `resetSchema(db/postgres.sql)`, dan bandingkan | Kolom (tanpa urutan), batasan, indeks, dan isi fungsi sama persis |
| TC-03 | `resetSchema(fixture lama, db/admin-tamu-rsvp.sql)`, isi satu undangan dan RSVP, lalu jalankan `db/admin-tamu-rsvp.sql` lagi | Yang kedua gagal, dan isi serta skema tetap |
| TC-04 | `wedding_rsvp_closed('2027-01-31', ...)` pada `2027-01-31 23:59:59.999+07` dan `2027-02-01 00:00:00.000+07`, serta batas `null` | `false`, `true`, `false` |
| TC-05 | Batas kemarin (WIB): tamu menyimpan RSVP, lalu membuka undangan | `closed`, RSVP lama tidak berubah, `rsvpClosed` true, jawaban lama terbaca |
| TC-06 | Batas dikosongkan setelah TC-05, tamu menyimpan lagi | `ok` |
| TC-07 | Tamu menyimpan isi yang sama dua kali pada RSVP bertanda admin | Satu baris, `filled_by_admin` false, `revision` naik 2, `updated_at` terisi |
| TC-08 | Tidak hadir disimpan dengan 0 orang, lalu hadir 2 | Satu RSVP berisi jawaban terakhir |
| TC-09 | Batas waktu lewat dan jumlah di atas kuota sekaligus | `closed`, bukan `quota` |
| TC-93 | Batas `2027-01-31`. Panggil `wedding_save_rsvp` saat jam uji `2027-01-31 23:59:59.999+07`, lalu isi lain saat `2027-02-01 00:00:00.000+07` | `ok` dan tersimpan, lalu `closed` dan simpanan pertama tidak berubah |
| TC-94 | Tamu mengirim sebelum batas, tetapi menunggu kunci sampai batas lewat. Ulangi untuk kunci undangan dan kunci `wedding_settings`. Pembanding: kunci lepas sebelum batas | `closed` dan RSVP tidak berubah, dua kali. Pembanding: `ok` |

Perbandingan TC-02 mengambil `information_schema.columns` (`table_name, column_name, data_type, column_default, is_nullable`), `pg_get_constraintdef`, `pg_indexes.indexdef`, dan `pg_get_functiondef` untuk skema `public`, semuanya diurutkan.

TC-93 dan TC-94 mengganti jam lewat `wedding_rsvp_closed`, tanpa menambah parameter uji di kode asli:

- **TC-93**, satu koneksi, satu transaksi yang diakhiri `rollback`: ganti nama fungsi asli menjadi `wedding_rsvp_closed_asli`, lalu buat `wedding_rsvp_closed` yang memanggilnya dengan `current_setting('uji.jam')::timestamptz`. Atur jam dengan `set local uji.jam`.
- **TC-94**, dua koneksi: fungsi pengganti menambahkan selisih tetap ke `p_at`, sehingga batas jatuh 3 detik dari sekarang. Koneksi pertama memegang kunci. Tes memastikan simpanan tamu sudah menunggu kunci **sebelum** batas, lalu melepas kunci setelah `pg_sleep_until` melewati batas. Skema dikembalikan lewat `t.after`. Tes ini gagal bila fungsi memakai `now()` atau membaca jam sebelum mengunci.

Kedua cara sudah dicoba pada Postgres 18 sementara, dengan hasil seperti di tabel.

### Task 2: API tamu

**Berkas:** `server/invitations.js`, `tests/invitations.test.mjs`

**Memakai:** status `closed` dari Task 1.
**Menghasilkan:** `json(data, status = 200, extra = {})` yang diekspor, dan `export function readPost(req, secure)`. `readPost` mengembalikan `{ body }`, atau `{ status, code, error }` dengan `code` `forbidden_origin`, `unsupported_type`, `too_large`, atau `invalid_input`.

- [x] Tulis TC-10 sampai TC-14, lalu jalankan `node --test tests/invitations.test.mjs` dan lihat gagal.
- [x] Pindahkan pemeriksaan `server/invitations.js:31-41` ke `readPost`, tanpa mengubah teks galat. Sebelum membaca `req.body`, tolak bila `content-length` lebih dari 8192, karena Vercel mengurai body sebelum ukurannya bisa dihitung. API tamu hanya meneruskan `error`.
- [x] Tambahkan `closed` menjadi 409 `{ error: 'RSVP sudah ditutup.', code: 'rsvp_closed' }`.
- [x] Jalankan lagi. Semua lolos, termasuk tes lama.

| TC | Uji | Hasil |
|---|---|---|
| TC-10 | `rpc` memberi `closed` | 409 dengan `code` `rsvp_closed` |
| TC-11 | `details` dengan `rsvpDeadline` dan `rsvpClosed` | Keduanya ada di `guest`. Tidak ada kelompok, `sent`, atau `filledByAdmin` |
| TC-12 | Origin lain, `text/plain`, body 8193 byte, body `[]`, dan JSON rusak | 403, 415, 413, 400, 400. Body hanya berisi `error` |
| TC-13 | `attendance: 'no', guests: 2`; `website: 'x'`; ucapan 1001 karakter | Disimpan 0; 400; 400 |
| TC-14 | Hanya cookie `wedding_admin` | 401, `rpc` tidak dipanggil |

### Task 3: Fungsi SQL admin dan `createAdminRpc`

**Berkas:** `db/admin-tamu-rsvp.sql`, `db/postgres.sql`, `server/database.js`, `tests/database.test.mjs`

**Menghasilkan:** `createAdminRpc(connectionString)`, yaitu `rpc(action, input)`. `undefined` atau `null` berarti barisnya tidak ada. Pool dibuat oleh satu fungsi bersama `createInvitationRpc`. Hash token, hash kode, dan `credential_hash` (SHA-256 dari `passwordHash`) dihitung di `server/database.js`.

| `action` | `input` | SQL | Hasil |
|---|---|---|---|
| `session` | `session, passwordHash` | `select` sesi yang hash token dan `credential_hash`-nya cocok dan belum kedaluwarsa | `true` atau kosong |
| `login` | `valid, session, passwordHash` | `wedding_admin_login(boolean, text, text)` | `ok`, `denied`, `limited` |
| `logout` | `session` | `delete` satu sesi | - |
| `dashboard` | - | `wedding_admin_dashboard()` | Bentuk persis contract 3.3 |
| `guest-create` | `id, name, quota, groupId, allowDuplicate, code` | `wedding_admin_create_guest(uuid, text, integer, uuid, boolean, text)` | `ok` dan `guest`, `exists`, `duplicate`, `group_missing` |
| `guest-update` | `id, name, quota, groupId, allowDuplicate` | `wedding_admin_update_guest(uuid, text, integer, uuid, boolean)` | `ok`, `missing`, `group_missing`, `duplicate`, `quota` |
| `guest-active` | `id, active` | `update ... returning true` | `true` atau kosong |
| `guest-sent` | `id, sent` | `update ... returning true` | `true` atau kosong |
| `guest-code` | `id, codeRevision, code` | `wedding_admin_new_code(uuid, integer, text)` | `ok` dan `guest`, `missing`, `conflict` |
| `guest-rsvp` | `id, attendance, guests, revision` | `wedding_admin_save_rsvp(uuid, text, integer, integer)` | `ok`, `missing`, `inactive`, `conflict` dan `rsvp`, `quota` |
| `group-create` | `name` | `insert ... on conflict do nothing returning` | `{ id, name }` atau kosong |
| `group-update` | `id, name` | `wedding_admin_rename_group(uuid, text)`, menangkap `unique_violation` | `ok`, `missing`, `taken` |
| `deadline` | `rsvpDeadline` | `update public.wedding_settings` | `true` |

Hasil fungsi berbentuk `{"status":"..."}` seperti fungsi yang ada, dan pemeriksaannya mengikuti urutan di kolom Hasil sesudah `ok`. `code` adalah 12 karakter tanpa tanda hubung.

- [x] Tulis TC-15 sampai TC-39, TC-39b, dan TC-95, lihat gagal, lalu tulis fungsi di kedua berkas SQL.
- [x] Fungsi bersama `wedding_rsvp_json(r public.rsvps) returns jsonb` dipakai `dashboard` dan `conflict`. Kosong bila `r.id` null. `updatedAt` memakai `to_char(... at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`, karena JSON bawaan Postgres memakai zona waktu koneksi.
- [x] `dashboard` adalah satu perintah `select`, sehingga semua bagiannya dari saat yang sama. Urutan tamu: `lower(name), created_at, id`.
- [x] Jalankan tes SQL, termasuk TC-01 sampai TC-03 lagi. Semua lolos.

Bagian yang tidak ditentukan oleh tanda tangan dan tes:

```sql
-- wedding_admin_login, setelah: select * into strict settings from public.wedding_settings for update
if settings.admin_retry_after > clock_timestamp() then return '{"status":"limited"}'; end if;
if p_valid is not true then
  update public.wedding_settings set
    admin_failed_attempts = case when settings.admin_failed_attempts >= 4 then 0 else settings.admin_failed_attempts + 1 end,
    admin_retry_after = case when settings.admin_failed_attempts >= 4 then clock_timestamp() + interval '10 minutes' end;
  return '{"status":"denied"}';
end if;
-- lalu: hitungan kembali 0, hapus sesi kedaluwarsa dan sesi dengan credential_hash lain, simpan sesi baru 24 jam

-- wedding_admin_update_guest, setelah undangan dikunci dan kelompok diperiksa
if lower(p_name) <> lower(btrim(guest.name)) then
  perform pg_advisory_xact_lock(hashtext('wedding_guest_name'));
  if not p_allow_duplicate and exists (
    select from public.wedding_invitations where lower(btrim(name)) = lower(p_name)
  ) then return '{"status":"duplicate"}'; end if;
end if;
if p_quota <> guest.quota and exists (
  select from public.rsvps where invitation_id = p_id and attendance = 'yes' and guests > p_quota
) then return '{"status":"quota"}'; end if;
```

`wedding_admin_create_guest` mengambil kunci nama yang sama sebagai perintah pertamanya. `wedding_admin_save_rsvp` membandingkan `answer.revision is distinct from p_revision` setelah undangan dikunci, dan `on conflict` tidak menyentuh `message`.

Uji bersamaan memakai dua koneksi: koneksi pertama menjalankan `begin` dan operasinya. Operasi kedua dimulai, dan tes menunggu sampai `pg_stat_activity.wait_event_type = 'Lock'`. Setelah itu koneksi pertama `commit`. Tes tidak memakai jeda tetap, kecuali TC-94 yang memang menunggu batas waktu.

| TC | Uji | Hasil |
|---|---|---|
| TC-15 | 5 kali salah lewat token berbeda, lalu benar | 5 `denied`, lalu `limited` |
| TC-16 | Percobaan saat dibatasi | `admin_retry_after` tidak berubah |
| TC-17 | `admin_retry_after` dibuat lampau, lalu password benar | `ok`, hitungan 0 |
| TC-18 | 4 salah, 1 benar, 1 salah, 1 benar | Yang terakhir `ok` |
| TC-19 | 6 percobaan salah bersamaan, lalu benar | Tepat 5 `denied`, 1 `limited`, lalu `limited`. Sesi admin lama tetap sah |
| TC-20 | Sesi baru | Kedaluwarsa 24 jam lagi (selisih di bawah 1 menit). Token dan `passwordHash` tidak tersimpan dalam bentuk asli |
| TC-21 | `expires_at` lampau; `passwordHash` lain; `logout` satu dari dua sesi | Kosong; kosong; hanya sesi itu yang gugur |
| TC-22 | Masuk dengan `passwordHash` baru | Sesi dengan hash lama dan sesi kedaluwarsa terhapus |
| TC-23 | Tambah "budi" saat "Budi" ada (juga saat "Budi" nonaktif), lalu `allowDuplicate` | `duplicate`, lalu `ok` |
| TC-24 | `id` sama dikirim dua kali; kelompok tidak ada | `exists`; `group_missing`. Tidak ada undangan tambahan |
| TC-25 | Undangan baru | Aktif, belum terkirim, `code_revision` 1. Kodenya membuka undangan |
| TC-26 | RSVP 3 orang, ubah nama dan kuota ke 2, pada undangan aktif dan nonaktif | `quota`, dan nama tidak berubah |
| TC-27 | Undangan lama kuota 2 dengan RSVP 3: ubah nama, lalu kuota 1, lalu 3 | `ok`, `quota`, `ok`. RSVP tidak berubah |
| TC-28 | Ubah nama | Tautan, kode, sesi, status, dan RSVP tetap. `wedding_guest` memberi nama baru |
| TC-29 | "Budi" menjadi "BUDI" saat ada "budi" lain; ganti ke nama undangan lain; dua layar menyimpan nama berbeda | `ok`; `duplicate`; nama terakhir berlaku |
| TC-30 | Kuota ke 2 bersamaan dengan RSVP tamu 3 orang, dalam kedua urutan | Tepat satu berhasil |
| TC-31 | Dua keadaan awal: (a) 5 kode salah, sehingga `retry_after` terisi; (b) 3 kode salah, sehingga `failed_attempts` 3. Pastikan keadaan awalnya, lalu buat kode baru | Langsung setelahnya, dibaca dari tabel: `failed_attempts` 0, `retry_after` null, `sent` false, `code_revision` 2. Lalu kode lama `denied`, kode baru `ok`, sesi lama ditolak, RSVP dan tautan tetap |
| TC-32 | Dua `guest-code` bersamaan dengan `codeRevision` sama, dan satu lagi yang terlambat | Satu `ok`, lainnya `conflict`. Kode yang tampil tetap berlaku |
| TC-95 | Dua `guest-code` berurutan, masing-masing dengan `codeRevision` terbaru (1, lalu 2) | Keduanya `ok`, `code_revision` 3. Kode awal dan kode pertama `denied`, hanya kode kedua `ok`. Sesi yang dibuka dengan kode pertama ditolak |
| TC-33 | Kode baru, atau nonaktif, bersamaan dengan RSVP tamu | Admin lebih dulu: tamu `denied` |
| TC-34 | Nonaktifkan, lalu aktifkan. Buat kode saat nonaktif | Sesi dan kode ditolak seperti kode salah, lalu berlaku lagi dengan RSVP yang sama. Kode baru dipakai setelah aktif |
| TC-35 | Admin mengisi hadir 2 pada RSVP berucapan, dan pada yang belum menjawab | Ucapan tetap, atau kosong. `filled_by_admin` true. Berhasil walau batas waktu lewat |
| TC-36 | `revision` lama, `null` saat RSVP sudah ada, dan dua simpanan bersamaan dengan `revision` sama atau `null` | `conflict` dengan jawaban terbaru, tepat satu yang tersimpan. Dikirim ulang dengan `revision` terbaru: `ok` |
| TC-37 | Undangan nonaktif; 3 orang pada kuota 2; undangan tidak ada | `inactive`; `quota`; `missing` |
| TC-38 | Kelompok: "teman" saat "Teman" ada; ganti "Teman" ke "TEMAN"; ganti ke nama kelompok lain; pindah kelompok; tanpa kelompok | Kosong; `ok`; `taken`; hanya kelompok baru; `ok` |
| TC-39 | Data AC-19 dan satu RSVP tanpa undangan; database kosong | Angka persis AC-19, RSVP itu tidak ada di daftar; semua 0 dengan daftar kosong. `updatedAt` berakhiran `Z`. Tidak ada hash, `retry_after`, atau sesi. Nama kembar urut menurut waktu dibuat |

Batas waktu yang diubah bersamaan dengan RSVP tamu diuji di TC-39b: admin menahan perubahan batas ke kemarin, lalu tamu mengirim. Setelah `commit`, tamu mendapat `closed`.

### Task 4: API admin dan password

**Berkas:** `server/password.js`, `scripts/admin-password.mjs`, `server/admin.js`, `tests/admin.test.mjs`

**Memakai:** `json`, `readPost` (Task 2), nama `action` dan hasil (Task 3).

**Menghasilkan:**

- `hashPassword(password): Promise<string>`, berbentuk `<salt 32 heksadesimal>:<scrypt 128 heksadesimal>` dengan salt acak. Pemisahnya `:` karena `$` diurai oleh Vite dan shell saat membaca `.env.local`.
- `verifyPassword(password, stored): Promise<boolean>`, memakai `timingSafeEqual`. Melempar galat bila `stored` kosong atau bentuknya salah.
- `createAdminApi({ rpc, passwordHash, makeToken, makeCode, secure = true })`, mengembalikan `handle(req)` seperti `createInvitationApi`. Bawaan `makeCode`: `randomBytes(6).toString('hex').toUpperCase()`. `accessCode` di respons berbentuk `XXXX-XXXX-XXXX`.

- [x] Tulis TC-40 sampai TC-52, lalu lihat gagal.
- [x] Tulis `server/password.js` dan skripnya. Skrip membaca stdin apa adanya, menolak masukan kosong dengan kode keluar 1, dan hanya mencetak hash.
- [x] Tulis `server/admin.js`: tabel route ke method dan validasi, diperiksa dengan `typeof route === 'string' && Object.hasOwn(...)`. `passwordHash` yang kosong atau salah bentuk memberi 503 di semua operasi.
- [x] Jalankan `node --test tests/admin.test.mjs tests/invitations.test.mjs`. Semua lolos.

Validasi: teks memakai `trim()` lalu `[...teks].length`, dan menolak `\u0000`. UUID `guest-create` harus versi 4, lainnya versi apa pun. `revision` dan `codeRevision` 1 sampai 2147483647. Tanggal harus `YYYY-MM-DD`, tahun mulai 0001, dan tetap sama setelah diurai. `password` tidak di-`trim`.

Teks galat (contract hanya menetapkan `rsvp_conflict` dan satu contoh `invalid_input`, lihat Q5):

| `code` | Status | Teks |
|---|---|---|
| `not_found` | 404 | Halaman tidak ditemukan. |
| `method_not_allowed` | 405 | Metode tidak diizinkan. |
| `forbidden_origin`, `unsupported_type`, `too_large` | 403, 415, 413 | Sama dengan API tamu |
| `invalid_input` (bentuk body) | 400 | Data tidak valid. |
| `invalid_input` (nama) | 400 | Nama harus diisi, maksimal 100 karakter. |
| `invalid_input` (nama kelompok) | 400 | Nama kelompok harus diisi, maksimal 50 karakter. |
| `invalid_input` (kuota) | 400 | Kuota harus 1 sampai 3 orang. |
| `invalid_input` (password) | 400 | Password harus diisi. |
| `invalid_input` (tanggal) | 400 | Tanggal batas tidak valid. |
| `invalid_input` (kehadiran, jumlah) | 400 | Kehadiran atau jumlah orang tidak valid. |
| `invalid_input` (lainnya) | 400 | Data tidak valid. |
| `unauthenticated` | 401 | Sesi berakhir. Masuk lagi. |
| `invalid_password` | 401 | Password salah. |
| `login_limited` | 429 | Terlalu banyak percobaan. Coba lagi dalam 10 menit. |
| `guest_missing` | 404 | Undangan tidak ditemukan. |
| `group_missing` | 409 pada tamu, 404 pada `group-update` | Kelompok tidak ditemukan. Muat ulang daftar. |
| `guest_exists` | 409 | Undangan ini sudah tersimpan. |
| `duplicate_name` | 409 | Nama ini sudah dipakai undangan lain. |
| `quota_below_rsvp` | 409 | Kuota tidak bisa di bawah jumlah orang yang sudah konfirmasi hadir. |
| `code_conflict` | 409 | Kode sudah diganti. Muat ulang, lalu buat kode baru lagi. |
| `guest_inactive` | 409 | Undangan nonaktif. Aktifkan dulu untuk mengisi RSVP. |
| `rsvp_conflict` | 409 | RSVP ini baru saja berubah. Periksa jawaban terbaru sebelum menyimpan. |
| `over_quota` | 409 | Jumlah orang melebihi kuota undangan. |
| `group_name_taken` | 409 | Nama kelompok sudah dipakai. |
| `unavailable` | 503 | Data belum bisa diproses. Silakan coba lagi. |

| TC | Uji | Hasil |
|---|---|---|
| TC-40 | `route` `x`, `constructor`, `['login','login']`, `register` | 404 `not_found` |
| TC-41 | Setiap route dengan method yang salah | 405 dan `Allow` yang benar |
| TC-42 | Setiap POST: tanpa `Origin`, `Origin` lain, `text/plain`, 8193 byte, `[]`. Lalu dua kesalahan sekaligus | Status dan `code` sesuai contract bagian 1. Yang lebih awal di urutan menang |
| TC-43 | Setiap route selain `login`: tanpa cookie, hanya cookie `wedding_session`, sesi ditolak `rpc`, dan body berisian salah tanpa sesi | 401 `unauthenticated`. Hanya `session` yang boleh dipanggil, tidak ada data tamu |
| TC-44 | Isian salah pada setiap operasi: nama kosong, spasi, 101 karakter, dan berisi NUL; kuota 0, 4, 1.5, `'2'`; `groupId` hilang; `id` bukan UUID, dan bukan versi 4 pada `guest-create`; `active: 1`; `revision` 0, hilang, dan 2147483648; `yes` dengan 0 atau 4; `no` dengan 1; tanggal `2027-02-30`, `0000-01-01`, `2027-1-1`, hilang | 400 `invalid_input`, operasi tidak dipanggil |
| TC-45 | Kuota 1 dan 3; nama 100 emoji; spasi tepi; isian tak dikenal; `rsvpDeadline` `null` dan tanggal lampau | Diterima. Nama yang diteruskan sudah tanpa spasi tepi |
| TC-46 | `login` benar | 200 `{ loggedIn: true }`. Cookie persis contract: `wedding_admin`, `Path=/api/admin`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age=86400`. Token tidak ada di body. `secure: false` tanpa `Secure` |
| TC-47 | `login` salah; dibatasi; kosong; password `' a '` | 401 tanpa cookie; 429; 400 tanpa memanggil `rpc`; spasi ikut diperiksa |
| TC-48 | `logout` | 200, sesi dihapus, `Max-Age=0` dengan `Path=/api/admin` |
| TC-49 | Setiap hasil `rpc` di Task 3 | Status, `code`, dan bentuk body sesuai contract 3.3 sampai 3.12. `rsvp_conflict` memuat `rsvp` |
| TC-50 | `guest-create` 201 dan `guest-code` 200 | `accessCode` `AB12-CD34-EF56`, dan kode tanpa tanda hubung diteruskan ke `rpc`. Respons `dashboard` tidak memuat kode |
| TC-51 | `rpc` melempar galat; `passwordHash` kosong; `passwordHash` rusak | 503 `unavailable`, tanpa rincian. Semua respons `private, no-store` dan `nosniff` |
| TC-52 | `hashPassword` dua kali untuk password sama; `verifyPassword` benar dan salah; skrip dengan stdin kosong | Hash berbeda; `true` dan `false`; kode keluar 1 |

### Task 5: Vercel dan server pengembangan

**Berkas:** `api/admin.js`, `server/dev-api.js`, `vite.config.js`, `.env.example`, `tests/admin.test.mjs`

**Memakai:** `createAdminApi`, `createAdminRpc`, `sendInvitationResponse`.
**Menghasilkan:** `createDevApi(handle)`, yaitu middleware `(req, res)` untuk server pengembangan.

- [x] `api/admin.js` meniru `api/invitation.js`, dengan `process.env.DATABASE_URL` dan `process.env.ADMIN_PASSWORD_HASH`.
- [x] Tulis TC-96 di `tests/admin.test.mjs`, lalu lihat gagal.
- [x] Pindahkan `vite.config.js:18-34` ke `createDevApi`, dipakai untuk `/api/invitation` dan `/api/admin`. Parameter yang berulang menjadi array seperti di Vercel. `Object.fromEntries(searchParams)` yang sekarang hanya menyimpan nilai terakhir, sehingga `route=login&route=dashboard` lolos sebagai `dashboard`. Susun dari `searchParams.getAll(nama)`: satu nilai tetap string, lebih dari satu menjadi array.
- [x] Di `vite.config.js`, `loadEnv` memakai `['DATABASE_', 'ADMIN_']`, dan `createAdminApi` memakai `secure: false`. Jalur `/api/rsvp` tidak berubah.
- [x] Tambahkan `ADMIN_PASSWORD_HASH=` dan satu baris keterangan di `.env.example`.
- [x] TC-53: jalankan tes SQL dulu agar skema `wedding_test` terbaru, lalu server pengembangan pada `wedding_test`:

```sh
ADMIN_PASSWORD_HASH="$(printf %s 'sandi-uji-lokal' | node scripts/admin-password.mjs)" \
node --env-file=.env.local -e "
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
require('node:child_process').spawn('npx', ['vite', '--host', '127.0.0.1', '--port', '5199', '--strictPort'], { stdio: 'inherit' })"
```

```sh
B='http://127.0.0.1:5199/api/admin?route='
curl -s -o /dev/null -w '%{http_code}\n' "${B}dashboard"                                  # 401
curl -s -c /tmp/admin.jar -H 'Origin: http://127.0.0.1:5199' -H 'Content-Type: application/json' \
  -d '{"password":"sandi-uji-lokal"}' "${B}login"                                         # {"loggedIn":true}
curl -s -b /tmp/admin.jar -o /dev/null -w '%{http_code}\n' "${B}dashboard"                # 200
curl -s -b /tmp/admin.jar -o /dev/null -w '%{http_code}\n' "${B}login&route=dashboard"    # 404
```

- [x] TC-54: `node -e "import('./api/admin.js').then(m => console.log(typeof m.default))"` mencetak `function`. `node --test tests/invitations.test.mjs tests/rsvp.test.mjs tests/admin.test.mjs` lolos.

| TC | Uji | Hasil |
|---|---|---|
| TC-96 | `http.createServer(createDevApi(handle))` dengan `createAdminApi` dan `createInvitationApi` asli serta `rpc` tiruan, dipanggil lewat `fetch`: `route=login&route=dashboard` dengan sesi sah, `route=dashboard`, `invite` berulang di API tamu, dan body 8193 byte | 404 tanpa memanggil `rpc`; 200; 401; 413 |

### Task 6: Batas waktu di undangan tamu

**Berkas:** `src/lib/rsvp-deadline.js`, `src/lib/invitation-store.js`, `src/components/RsvpCard.vue`, `src/views/HomeView.vue`, `src/views/InvitationGate.vue`, `tests/rsvp-card.test.mjs`

**Menghasilkan:**

- `deadlineLabel(deadline)`: `'2027-01-31'` menjadi `31 Januari 2027`
- `closesAt(deadline)`: milidetik pukul 00.00 WIB hari berikutnya, atau `Infinity` bila `null`
- `createInvitationStore({ fetch, invite })` dengan `state` (`reactive`, berisi `invitation`), `load()`, `refresh()`, dan `saveRsvp(form)` yang mengembalikan `{ ok, error }`
- `RsvpCard` dengan props `guest` dan `save` (yaitu `saveRsvp`), serta event `refresh` dan `saved`

- [x] Tulis TC-55 sampai TC-59 dan TC-97 sampai TC-101. Komponen dirender memakai `createServer` Vite (`configFile: false`, plugin Vue, `middlewareMode: true`, `ws: false`, `optimizeDeps.noDiscovery: true`, `appType: 'custom'`), `ssrLoadModule`, dan `renderToString` dari `vue/server-renderer`. `vue` diimpor langsung oleh tes, tidak lewat `ssrLoadModule`. Cara ini sudah dicoba pada `HomeView.vue` dan berhasil.
- [x] Tulis `createInvitationStore` dengan aturan ini. `state.invitation.guest` adalah satu-satunya sumber jawaban dan status tertutup:
  1. Setiap `load`, `refresh`, simpanan berhasil, dan galat `rsvp_closed` menaikkan nomor urut. Respons `details` hanya dipakai bila nomornya masih yang terbaru. Jadi respons yang diminta sebelum simpanan selesai selalu dibuang, walau tiba belakangan atau `refresh` berikutnya gagal.
  2. Simpanan berhasil: ganti `guest.rsvp` dengan isian yang dikirim (0 orang bila tidak hadir, ucapan tanpa spasi tepi), lalu panggil `refresh`.
  3. Galat `rsvp_closed`: ubah `guest.rsvpClosed` menjadi true untuk sementara, lalu panggil `refresh`. Bila `refresh` gagal, kartu tetap tertutup sampai muat ulang berikutnya berhasil.
  4. Respons `details` terbaru mengganti seluruh `guest`. Karena itu perubahan dari admin menggantikan jawaban lokal, dan RSVP terbuka lagi bila batas diperpanjang atau dikosongkan.
  5. Galat jaringan dan 503 saat `refresh` diabaikan. Respons 401 mengosongkan `invitation`, sehingga tamu kembali ke halaman kode.
- [x] `InvitationGate` memakai store ini untuk memuat undangan. `unlock` tetap di sana. `HomeView` tidak dilepas saat `refresh`, sehingga isian tetap ada. Prop `invite` di `HomeView` diganti `save`, karena hanya dipakai untuk mengirim RSVP.
- [x] Pindahkan kartu dan formulir (`HomeView.vue:73-104`, `:157`, dan gaya scoped `:175-176`) ke `RsvpCard.vue`, dan pengirimannya ke `saveRsvp`. `HomeView` menampilkan toast saat `saved`, dan meneruskan `refresh`.
- [x] Bila `rsvpDeadline` ada, tampilkan "Konfirmasi paling lambat 31 Januari 2027."
- [x] Kartu tertutup hanya berdasarkan `guest.rsvpClosed`. Tampilkan `guest.rsvp` (kehadiran, jumlah, ucapan) tanpa tombol ubah. Bila belum menjawab: "RSVP sudah ditutup."
- [x] Panel "Pesanmu sudah sampai!" juga membaca `guest.rsvp`, bukan isian formulir. "Ubah konfirmasi" mengisi formulir dari `guest.rsvp` terbaru. Selain itu, muat ulang tidak pernah mengubah isian yang belum dikirim, termasuk saat RSVP ditutup lalu dibuka lagi.
- [x] Kartu mengirim `refresh` saat halaman kembali terlihat (`visibilitychange`), dan satu kali per tanggal batas saat jam perangkat melewati `closesAt`. Pemeriksaannya tiap detik dengan `setInterval`, karena `setTimeout` tidak bisa menunggu lebih dari 24 hari. Keduanya dihentikan saat komponen dilepas.
- [x] Nama dan kuota di `HomeView` dan kartu menjadi `computed` dari props. Bila kuota turun, pilihan jumlah ikut diturunkan. `HomeView` mengembalikan `document.body.style.overflow` saat dilepas, agar halaman kode tetap bisa digeser.
- [x] Jalankan `node --test tests/rsvp-card.test.mjs`. Semua lolos.

| TC | Uji | Hasil |
|---|---|---|
| TC-55 | `closesAt('2027-01-31')`, `closesAt(null)`, `deadlineLabel('2027-01-31')` | `Date.parse('2027-01-31T17:00:00Z')`, `Infinity`, `31 Januari 2027` |
| TC-56 | Kartu terbuka dengan dan tanpa batas | Formulir ada. Tanggal tampil hanya bila ada batas |
| TC-57 | Tertutup dengan jawaban hadir 2 dan ucapan | Jawaban tampil. Tidak ada formulir atau tombol "Ubah konfirmasi" |
| TC-58 | Tertutup tanpa jawaban | "RSVP sudah ditutup." |
| TC-59 | Ucapan dan nama berisi `<b>x</b>` | Tampil sebagai teks |
| TC-60 | Browser: isi formulir tanpa mengirim, pindah tab, kembali | `details` dimuat ulang, dan isian tetap ada |
| TC-61 | Browser: formulir terbuka, admin menutup RSVP, tamu mengirim | Kartu menjadi tertutup tanpa galat umum |
| TC-97 | Store: `refresh` A dimulai, RSVP disimpan, `refresh` B dimulai. B dijawab lebih dulu, lalu A dengan jawaban lama. Ulangi dengan B gagal | Jawaban B dipakai; bila B gagal, jawaban yang baru disimpan tetap tampil. A dibuang di keduanya |
| TC-98 | Store: tamu menyimpan hadir 2, lalu admin mengubahnya menjadi tidak hadir. `refresh`, lalu render kartu terbuka dan tertutup | Keduanya menampilkan tidak hadir, bukan jawaban lokal |
| TC-99 | Store: `rsvp_closed`, lalu `refresh` gagal, dan `details` lama yang masih terbuka tiba belakangan | `rsvpClosed` tetap true, `guest.rsvp` tidak berubah |
| TC-100 | Lanjutan TC-99: batas diperpanjang, lalu `refresh`. Ulangi dengan batas dikosongkan | `rsvpClosed` false, formulir dirender lagi |
| TC-101 | Store: `refresh` mendapat 401; 503; simpanan tidak hadir dengan `guests: 2` | `invitation` kosong; tidak berubah; `guest.rsvp.guests` 0 |
| TC-102 | Browser: isi ucapan tanpa mengirim, admin menutup RSVP, pindah tab dan kembali. Admin memperpanjang batas, pindah tab dan kembali | Kartu tertutup, lalu formulir terbuka lagi dengan ucapan yang sama |
| TC-103 | Browser: tamu sudah menjawab, admin mengubah jawaban, tamu kembali ke halaman dan menekan "Ubah konfirmasi" | Panel dan formulir berisi jawaban dari admin |

TC-60, TC-61, TC-102, dan TC-103 dijalankan di Task 9.

### Task 7: Logika layar admin

**Berkas:** `src/lib/admin.js`, `src/lib/admin-store.js`, `tests/admin-screen.test.mjs`

**Menghasilkan:**

- `linkMessage(guest, origin)` dan `codeMessage(accessCode)`, dengan teks persis BR-37 sebagai template literal
- `filterGuests(guests, { name, rsvp, group, sent, active })`. `rsvp`: `yes`, `no`, `none`. `group`: UUID atau `none`. `sent` dan `active`: `yes`, `no`. String kosong berarti semua
- `savedLabel(updatedAt)`: waktu WIB, atau `Belum tercatat`
- `rsvpForm(guest)`: salinan `{ attendance, guests, revision }` saat formulir dibuka. `guests` paling banyak sebesar kuota, dan `revision` `null` bila belum menjawab
- `createAdminStore({ fetch })` dengan:
  - `state` (`reactive`): `view` (`loading`, `login`, `dashboard`), `data`, `loading`, `loadError`, `stale`, `message`, `filters` (isi `filterGuests`, awalnya semua string kosong)
  - `load()`, `login(password)`, `logout()`, `clearFilters()`
  - `act(route, body)`, mengembalikan `{ ok, data, code, error, lost, reloaded }`. `reloaded` adalah promise muat ulang
  - `createGuest(form)`, mengembalikan hasil `act` ditambah `existing`, yaitu tamu dengan `id` itu bila ternyata sudah tersimpan

- [x] Tulis TC-62 sampai TC-77 dan TC-104, lalu lihat gagal.
- [x] `load` memakai nomor urut. Hanya respons dari permintaan terbaru yang dipakai. Nomor itu juga naik saat keluar dan saat 401.
- [x] `act` yang berhasil langsung mengembalikan hasil dan memulai `load`, sehingga kode baru tampil tanpa menunggu daftar. Bila `load` itu gagal, data lama tetap tampil dan `stale` menjadi true.
- [x] `lost` bernilai true untuk galat jaringan, respons bukan JSON, 503, atau tidak ada jawaban dalam 20 detik (`AbortSignal.timeout(20000)`). Batas itu sekaligus membuat respons yang terlambat diabaikan.
- [x] 401 `unauthenticated` menghapus `data`, mengubah `view` menjadi `login`, dan mengisi `message`. 401 `invalid_password` tidak. Keluar dan 401 juga mengosongkan `filters`, karena pencarian bisa memuat nama tamu.
- [x] Kode akses, password, dan data tamu tidak ditulis ke `localStorage`, `sessionStorage`, URL, atau log.
- [x] Jalankan `node --test tests/admin-screen.test.mjs`. Semua lolos.

| TC | Uji | Hasil |
|---|---|---|
| TC-62 | Pesan untuk "Budi & Pasangan" | `===` teks BR-37 dengan `https://contoh.example/?invite=<link>` dan kode |
| TC-63 | Isi silang pesan | Pesan tautan tidak memuat kode. Pesan kode tidak memuat tautan |
| TC-64 | `filterGuests` dengan "bud" dan `rsvp: 'yes'`; semua filter sekaligus; tanpa kelompok; tidak ada hasil | Hanya yang cocok dengan semua syarat, urutan tetap. `summary` tidak berubah |
| TC-65 | `savedLabel(null)` dan `2027-01-10T18:15:00.000Z` | `Belum tercatat`; memuat 11 Januari dan pukul 01.15 WIB |
| TC-66 | Nama `$& {kode} {tautan}` | Nama muncul apa adanya |
| TC-67 | `rsvpForm`, lalu daftar dimuat ulang dengan `revision` lebih besar | `revision` di formulir tetap yang lama |
| TC-68 | Muat pertama gagal | `loadError` terisi, `data` null, tidak ada angka. Coba lagi berhasil |
| TC-69 | Tindakan berhasil | `dashboard` dipanggil sekali lagi, dan `data` diganti |
| TC-70 | Tindakan berhasil, muat ulang gagal | `ok` true, `stale` true, `accessCode` tetap ada di hasil |
| TC-71 | 401 saat memuat dan saat menyimpan | `view` `login`, `data` null |
| TC-72 | Dua `load` dengan jawaban terbalik; `load` selesai setelah keluar | Yang terbaru dipakai; `data` tetap null |
| TC-73 | `invalid_password` dan `login_limited` | Tetap di `login`, teks galat tampil |
| TC-74 | `createGuest` kehilangan respons: `id` ada; `id` tidak ada; `guest_exists`; daftar gagal dimuat | `existing` terisi; kosong, dan bisa dikirim ulang dengan `id` sama; `existing` terisi; `existing` kosong dan `stale` true |
| TC-75 | `guest-code` mendapat 503 atau galat jaringan | `lost` true, dan daftar dimuat ulang |
| TC-76 | `rsvp_conflict` | Hasil memuat jawaban terbaru, dan isian tidak berubah. Dikirim ulang dengan `revision` terbaru |
| TC-77 | Dashboard terbuka tanpa tindakan | Tidak ada permintaan berkala |
| TC-104 | `clearFilters` setelah kelima filter diisi; keluar saat filter terisi | Semua kosong dan `filterGuests` mengembalikan seluruh daftar, tanpa permintaan baru; `filters` kosong |

### Task 8: Halaman admin dan build

**Berkas:** `admin.html`, `src/admin.js`, `src/views/AdminView.vue`, `src/components/GuestDetail.vue`, `vite.config.js`, `scripts/verify-build.mjs`, `tests/admin-screen.test.mjs`

**Memakai:** semua hasil Task 7.

- [x] Tambahkan TC-78 sampai TC-81 dan TC-105 dengan cara render di Task 6, lalu lihat gagal. `AdminView` menerima `store` sebagai prop, dan `src/admin.js` membuatnya dengan `createAdminStore({ fetch: (...args) => fetch(...args) })`.
- [x] `admin.html` meniru `index.html` (`lang="id"`, viewport, `noindex, nofollow`, `no-referrer`) dengan judul "Admin undangan". `src/admin.js` memuat `style.scss` untuk warna dan `primary-button`.
- [x] `AdminView`: halaman masuk, ringkasan, batas waktu (ubah dan kosongkan), pencarian dan filter, muat ulang, keluar, daftar, tambah tamu, serta tambah dan ganti nama kelompok. Tata letak mengikuti FSD bagian 5. Angka hanya dari `summary`.
- [x] Daftar kosong punya dua keadaan. Belum ada tamu: "Belum ada tamu." dengan tombol "Tambah tamu". Ada tamu tetapi tidak ada yang cocok: "Tidak ada tamu yang cocok." dengan tombol "Hapus filter" yang memanggil `clearFilters`, sehingga pencarian dan semua filter kosong dan seluruh daftar tampil.
- [x] `GuestDetail`: semua isi "Rincian tamu" FSD, ubah nama, kuota, dan kelompok, aktif, terkirim, salin pesan tautan, kode baru, dan RSVP. "Melebihi kuota" tampil di daftar dan rincian bila `rsvp.guests > quota`.
- [x] Formulir tambah tamu membuat `id` sekali dengan `crypto.randomUUID()`, dan membuat yang baru hanya setelah berhasil atau dibuka lagi.
- [x] `duplicate_name`: tampilkan peringatan dengan pilihan "Tetap simpan" (`allowDuplicate: true`). Persetujuan gugur bila nama diubah lagi.
- [x] Kode baru: konfirmasi di halaman (bukan `confirm()`) berbunyi "Kode lama dan sesi tamu yang terbuka tidak akan berlaku lagi." Bila `lost` atau `code_conflict`: "Kode lama mungkin sudah tidak berlaku. Buat kode baru sekali lagi." Lalu ulangi dengan `codeRevision` dari daftar terbaru.
- [x] Panel kode menampilkan pesan tautan dan pesan kode dengan tombol salin masing-masing. Kode hanya ada di variabel komponen, dan dihapus saat panel ditutup, saat keluar, dan saat 401. Bila papan klip ditolak, teksnya tetap bisa dipilih dan tampil "Tidak dapat menyalin. Silakan salin secara manual."
- [x] `rsvp_conflict`: jawaban terbaru dan isian admin berdampingan, dengan pilihan "Pakai jawaban terbaru" dan "Simpan isian saya". Pilihan kedua memakai `revision` terbaru. Ucapan hanya dibaca. Tombol RSVP tidak ada untuk undangan nonaktif, dan tidak ada tombol kosongkan RSVP.
- [x] Tombol simpan nonaktif selama permintaan berjalan. Isian tetap ada saat gagal. `stale`: "Tersimpan, tetapi daftar belum terbaru." dengan tombol coba lagi. Bila hasil tindakan tidak diketahui, tampilkan "Daftar belum terbaru."
- [x] Setiap isian punya `label`, galat memakai `role="alert"`, dan fokus pindah ke panel yang dibuka. Tidak memakai `v-html`.
- [x] `vite.config.js`: `build.rollupOptions.input` berisi `index.html` dan `admin.html`.
- [x] `verify-build.mjs`: `/admin.html` ada. `/index.html` tidak merujuk berkas JS atau CSS yang hanya dirujuk `/admin.html`. Tidak ada berkas klien yang memuat `ADMIN_PASSWORD_HASH`, `DATABASE_URL`, atau `postgres://`.
- [x] TC-82: `npm run build && node scripts/verify-build.mjs`, kode keluar 0. `grep -rn "v-html" src` tidak menemukan apa pun.

| TC | Uji | Hasil |
|---|---|---|
| TC-78 | Render `login`, `loading`, dan `loadError` | Masing-masing sesuai tabel keadaan FSD bagian 5. Tidak ada angka 0 saat gagal. Tidak ada pendaftaran admin |
| TC-79 | Render dashboard kosong, dan daftar | Tombol tambah tamu; satu baris per tamu dengan status dan tanda "Diisi admin" |
| TC-80 | RSVP 3 orang pada kuota 2, lalu kuota 3 | "Melebihi kuota" tampil, lalu hilang |
| TC-81 | Rincian undangan nonaktif; nama `<img src=x>` | Tidak ada tombol isi RSVP; tampil sebagai teks |
| TC-105 | Render dengan dua tamu dan `filters.name` yang tidak cocok | "Tidak ada tamu yang cocok." dan tombol "Hapus filter". Ringkasan tetap. Teks "Belum ada tamu." tidak ada |

### Task 9: Dokumentasi dan pemeriksaan akhir

**Berkas:** `README.md`, `AGENTS.md`

- [x] README, "Kelola daftar tamu": pakai `/admin.html`. Cara SQL tetap ada sebagai cadangan. Perbaiki kalimat bahwa kode hilang berarti membuat undangan baru.
- [x] README, "Konfigurasi database": urutan untuk database berisi, yaitu `pg_dump`, lalu `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/admin-tamu-rsvp.sql`, lalu kode baru. Sertakan ringkasan pembatalan dari ERD bagian 6.
- [x] README: cara membuat `ADMIN_PASSWORD_HASH`, dijalankan pemilik. Gunakan password acak yang panjang. Mengganti password berarti membuat hash baru dan memuat ulang server atau deployment.

```sh
read -rs PW; printf %s "$PW" | node scripts/admin-password.mjs; unset PW
```

- [x] README, "Produksi": `ADMIN_PASSWORD_HASH` wajib di Vercel. Pilihan Supabase membutuhkan RLS dan pencabutan akses pada tabel dan fungsi baru (ERD bagian 5), dan `db/admin-tamu-rsvp.sql` tidak melakukannya.
- [x] AGENTS.md: tambahkan berkas baru di tabel Struktur, dan berkas tes baru di "Tes tanpa database".
- [x] Pemeriksaan lengkap, semua dengan kode keluar 0 dan `skipped 0`:

```sh
node --env-file=.env.local --test tests/*.test.mjs
npm run build
node scripts/verify-build.mjs
```

- [x] Pemeriksaan browser pada server TC-53, lebar 360 px dan desktop, dengan nama karangan. Lampirkan tangkapan layar di laporan.

| TC | Langkah | Hasil |
|---|---|---|
| TC-83 | Buka semua layar pada 360 px | `document.documentElement.scrollWidth <= 360` |
| TC-84 | Tambah tamu, salin kedua pesan, tutup panel | Papan klip sama dengan BR-37, status tetap belum terkirim, kode tidak ada lagi di halaman |
| TC-85 | Tandai terkirim, lalu batalkan | Status dan ringkasan ikut berubah |
| TC-86 | Tamu mengirim RSVP saat dashboard terbuka | Dashboard tidak berubah sampai muat ulang ditekan |
| TC-87 | Tamu mengirim RSVP saat formulir admin terbuka, lalu admin menyimpan. Ulangi dengan dua layar admin | Jawaban berdampingan. "Simpan isian saya" menyimpan dengan tanda "Diisi admin" |
| TC-88 | Kode baru: batal, lalu setuju. Ulangi saat server dimatikan sebelum menjawab | Batal tidak mengubah kode. Peringatan muncul, dan kode terakhir berlaku |
| TC-89 | Matikan server, lalu simpan | Pesan galat, isian tetap, tombol aktif lagi |
| TC-90 | Tombol simpan ditekan dua kali cepat | Satu permintaan |
| TC-91 | Nonaktifkan undangan yang sedang dibuka tamu, lalu aktifkan | Tamu kembali ke halaman kode, lalu kode lama berlaku lagi |
| TC-92 | Keluar, lalu tekan tombol kembali browser | Tidak ada data tamu |
| TC-106 | Isi pencarian dan filter sampai tidak ada hasil, lalu tekan "Hapus filter" | Semua isian filter kosong dan seluruh tamu tampil |

- [x] Jalankan TC-60, TC-61, TC-102, dan TC-103. Matikan server pengembangan yang dinyalakan, dan hapus `/tmp/admin.jar`.

## 6. Pemetaan

### Aturan bisnis

| Aturan | Task | Test case |
|---|---|---|
| BR-01 | 4, 8 | TC-40, TC-78 |
| BR-02 | 4 | TC-43 |
| BR-03 | 3, 4 | TC-15 sampai TC-19, TC-47 |
| BR-04 | 3, 4 | TC-20 sampai TC-22, TC-46, TC-48 |
| BR-05 | 4 | TC-44, TC-45 |
| BR-06 | 3 | TC-26, TC-27 |
| BR-07 | 3 | TC-30, TC-37 |
| BR-08 | 3, 8 | TC-23, TC-29 |
| BR-09 | 3 | TC-28 |
| BR-10, BR-11 | 3 | TC-38 |
| BR-12 | 4, 8 | TC-50, TC-84 |
| BR-13, BR-14 | 3 | TC-31 sampai TC-33, TC-95 |
| BR-15 | 7 | TC-63 |
| BR-16 | 3, 8 | TC-84, TC-85 |
| BR-17, BR-18 | 3, 6 | TC-33, TC-34, TC-91 |
| BR-19 | 1 | TC-07, TC-08 |
| BR-20, BR-23 | 3 | TC-35 |
| BR-21 | 1, 6 | TC-07, TC-98, TC-103 |
| BR-22 | 3, 7, 8 | TC-36, TC-67, TC-76, TC-87 |
| BR-24 | 3, 4, 8 | TC-37, TC-44, TC-81 |
| BR-25, BR-28 | 1, 4, 6 | TC-05, TC-06, TC-45, TC-100, TC-102 |
| BR-26 | 1, 2, 6 | TC-04, TC-05, TC-09, TC-10, TC-93, TC-94, TC-99 |
| BR-27 | 3 | TC-35 |
| BR-29, BR-30 | 3 | TC-39 |
| BR-31, BR-32 | 3, 7, 8 | TC-39, TC-64, TC-104 sampai TC-106 |
| BR-33 | 7, 8 | TC-69, TC-77, TC-86 |
| BR-34 | 3 | TC-39 |
| BR-35 | 1, 3, 8 | TC-01, TC-27, TC-80 |
| BR-36 | 3 | TC-29 |
| BR-37 | 7 | TC-62, TC-66 |

### Kriteria terima

| Kriteria | Test case | Kriteria | Test case |
|---|---|---|---|
| AC-01 | TC-43 | AC-15 | TC-36, TC-76, TC-87 |
| AC-02 | TC-15, TC-17, TC-18 | AC-16 | TC-37, TC-44, TC-81 |
| AC-03 | TC-20 sampai TC-22, TC-48 | AC-17 | TC-04, TC-35, TC-93, TC-94 |
| AC-04 | TC-44, TC-45 | AC-18 | TC-06, TC-100, TC-102 |
| AC-05 | TC-26 | AC-19 | TC-39, TC-64 |
| AC-06 | TC-30 | AC-20 | TC-64 |
| AC-07 | TC-23 | AC-21 | TC-68, TC-78 |
| AC-08 | TC-28 | AC-22 | TC-40, TC-78 |
| AC-09 | TC-38 | AC-23 | TC-07, TC-08 |
| AC-10 | TC-50, TC-84 | AC-24 | TC-69, TC-77, TC-86 |
| AC-11 | TC-31, TC-32, TC-95 | AC-25 | TC-39 |
| AC-12 | TC-63, TC-84 | AC-26 | TC-27, TC-39, TC-80 |
| AC-13 | TC-34, TC-39, TC-91 | AC-27 | TC-29 |
| AC-14 | TC-07, TC-35 | AC-28 | TC-62, TC-66, TC-84 |

### Operasi dan galat contract

Semua operasi admin dikerjakan di Task 3 (SQL) dan Task 4 (API). Galat umum `not_found`, `method_not_allowed`, `forbidden_origin`, `unsupported_type`, `too_large`, `invalid_input`, `unauthenticated`, dan `unavailable` diuji TC-40 sampai TC-45, TC-51, dan TC-96.

| Operasi | Galat khusus | Test case |
|---|---|---|
| `login` | `invalid_password`, `login_limited` | TC-15 sampai TC-20, TC-46, TC-47, TC-73 |
| `logout` | - | TC-21, TC-48 |
| `dashboard` | - | TC-39, TC-49 |
| `guest-create` | `guest_exists`, `duplicate_name`, `group_missing` | TC-23 sampai TC-25, TC-49, TC-50, TC-74 |
| `guest-update` | `guest_missing`, `group_missing`, `duplicate_name`, `quota_below_rsvp` | TC-26 sampai TC-30, TC-49 |
| `guest-active` | `guest_missing` | TC-33, TC-34, TC-49 |
| `guest-sent` | `guest_missing` | TC-49, TC-85 |
| `guest-code` | `guest_missing`, `code_conflict` | TC-31 sampai TC-34, TC-49, TC-50, TC-75, TC-88, TC-95 |
| `guest-rsvp` | `guest_missing`, `guest_inactive`, `rsvp_conflict`, `over_quota` | TC-35 sampai TC-37, TC-49, TC-76 |
| `group-create` | `group_name_taken` | TC-38, TC-49 |
| `group-update` | `group_missing`, `group_name_taken` | TC-38, TC-49 |
| `deadline` | - | TC-05, TC-06, TC-39b, TC-45, TC-49 |
| Tamu `details` | - | TC-05, TC-11, TC-56 sampai TC-60, TC-97 sampai TC-103 |
| Tamu `rsvp` | `rsvp_closed` | TC-05, TC-09, TC-10, TC-12, TC-13, TC-61, TC-93, TC-94, TC-99 |

## 7. Pertanyaan terbuka

Q1 dan Q2 perlu dijawab bersama persetujuan rencana, karena mengubah kode. Q3 dihapus dan menjadi keputusan rencana di bagian 3.

| No | Pertanyaan | Yang ditulis di rencana ini |
|---|---|---|
| Q1 | FSD dan contract tidak menyebut alamat halaman dashboard. Boleh `/admin.html`? | `/admin.html`, karena sama di Vercel dan server pengembangan tanpa konfigurasi. `/admin` butuh aturan tambahan di keduanya |
| Q2 | Bila sesi admin berakhir tepat saat menyimpan, isian formulir dibuang atau dikembalikan setelah masuk lagi? Rinciannya di bawah tabel | Pilihan A, sampai pemilik memutuskan |
| Q4 | Siapa yang menerapkan `db/admin-tamu-rsvp.sql` ke `wedding` dan mengisi `ADMIN_PASSWORD_HASH`, dan kapan? | Pemilik, setelah semua task lolos. Tidak menghalangi pengerjaan |
| Q5 | Contract tidak menetapkan bunyi sebagian besar galat, dan FSD tidak menetapkan semua teks layar. Setuju dengan teks di Task 4, 6, dan 8? | Teks di task tersebut |
| Q6 | Boleh memperbarui `AGENTS.md` (tabel struktur dan perintah tes)? | Ya, di Task 9 |
| Q7 | Apakah produksi akan memakai Supabase? Bila ya, perlu berkas SQL tersendiri untuk RLS sebelum deploy | Tidak dibuat. README hanya memberi peringatan |

**Q2.** FSD bagian 5 menulis "Gagal menyimpan: isian admin tidak hilang". Contract bagian 1 menulis bahwa saat 401 layar "membuang data tamu yang sudah dimuat", dan tidak menyebut isian yang sedang diketik. Di kedua pilihan, perubahan tidak tersimpan, admin kembali ke halaman masuk, dan daftar tamu dibuang.

| | A. Isian dibuang | B. Isian dikembalikan setelah masuk lagi |
|---|---|---|
| Yang dialami admin | Mengetik ulang. Terjadi paling sering sekali per 24 jam, atau saat password diganti | Formulir yang sama terbuka lagi dengan isiannya, lalu admin menekan simpan sendiri |
| Data tamu | Tidak ada yang tersisa di halaman | Nama atau jawaban di isian itu tetap ada di memori halaman selama belum masuk lagi, tetapi tidak ditampilkan. Hilang bila tab ditutup |
| Kesesuaian | FSD bagian 5 tidak terpenuhi untuk kasus ini, sehingga FSD perlu mencatat pengecualian | Memenuhi FSD. Contract perlu mencatat bahwa isian formulir bukan "data yang sudah dimuat" |
| Pekerjaan | Tidak ada tambahan (TC-71) | Task 7 dan 8 bertambah: menyimpan satu isian di store, membukanya kembali dengan `id` dan `revision` asalnya, dan menghapusnya saat admin keluar sendiri. Perlu test case untuk ketiganya |

Catatan galat keluar: "Keluar gagal. Silakan coba lagi." ditampilkan ketika sesi belum dapat diakhiri.
