# Undangan Ihsan & Syifa

Undangan pernikahan bergaya WhatsApp. Tamu membuka tautan unik, memasukkan kode akses, lalu melihat detail acara dan mengirim RSVP. Teks antarmuka, dokumen, dan pesan galat memakai bahasa Indonesia.

Folder ini (`invitation/`) adalah root repo. Repo GitHub-nya **publik**.

## Stack

- Vue 3 (`<script setup>`, JavaScript), Vite, SCSS, `lucide-vue-next`
- Vercel Function di `api/`, Node.js 22.13+
- Postgres 18 lewat `pg`, tanpa ORM
- Tes: `node:test` bawaan Node

## Sumber kebutuhan

Bila bertentangan, yang lebih atas menang:

1. `docs/fsd/`, `docs/erd/`, `docs/contracts/` yang berstatus `Disetujui`
2. `README.md`: perilaku sekarang, database, dan produksi
3. `docs/plans/`: rencana dan arah yang belum tentu disetujui
4. `../prd.md`: gagasan awal. Sebagian sudah tidak sesuai kode, misalnya Tailwind

`docs/superpowers/plans/` adalah arsip rencana lama.

## Struktur

| Path | Isi |
|---|---|
| `src/views/InvitationGate.vue` | Pintu masuk: cek tautan, minta kode, muat undangan |
| `src/views/HomeView.vue`, `src/components/RsvpCard.vue` | Tampilan undangan dan kartu RSVP |
| `admin.html`, `src/admin.js`, `src/admin.scss`, `src/views/AdminView.vue` | Dashboard admin dan gayanya |
| `src/components/AttendanceSummary.vue`, `GuestDetail.vue`, `GuestImport.vue`, `SidePanel.vue` | Ringkasan, rincian tamu, impor tamu, dan panel samping admin |
| `src/lib/` | Store undangan dan admin, format batas dan pesan |
| `api/invitation.js`, `api/admin.js` | Vercel Function tipis, merangkai modul `server/` |
| `server/admin.js`, `server/password.js`, `server/dev-api.js` | API admin, password dan middleware pengembangan |
| `server/invitations.js` | Route, validasi, cookie, dan respons API tamu |
| `server/database.js` | Pool Postgres dan pemanggilan fungsi SQL |
| `server/invitation-details.js` | Detail acara contoh |
| `db/postgres.sql`, `db/admin-tamu-rsvp.sql` | Skema database kosong dan migrasi database berisi |
| `src/lib/guest-file.js` | Membaca daftar tamu dari Excel dan CSV |
| `scripts/seed-admin.mjs` | Membuat password admin dan menyimpan hash-nya di `.env.local` |
| `scripts/admin-password.mjs` | Membuat hash password admin dari stdin |
| `vite.config.js` | Build, dan API untuk server pengembangan |

Jalur lama, jangan ditiru atau dikembangkan: `api/rsvp.js` (selalu 410), `server/index.js`, `server/validation.js`, `drizzle/`, `drizzle.config.ts`, `db/schema.ts`, dan `supabase/`. `npm run build` masih memakai `server/index.js`, dan server pengembangan masih memakai `drizzle/`, jadi jangan dihapus tanpa rencana.

## Perintah

Jalankan dari folder ini.

| Kegunaan | Perintah |
|---|---|
| Server pengembangan | `npm run dev` |
| Semua tes | `node --env-file=.env.local --test --test-concurrency=1 tests/*.test.mjs` |
| Tes tanpa database | `node --test tests/invitations.test.mjs tests/rsvp.test.mjs tests/admin.test.mjs tests/rsvp-card.test.mjs tests/admin-screen.test.mjs tests/guest-import.test.mjs` |
| Build | `npm run build` |
| Periksa hasil build | `node scripts/verify-build.mjs` (setelah build) |

Tidak ada linter, formatter, atau typecheck. Pemeriksaan lengkap berarti semua tes, build, dan periksa hasil build, semuanya dengan kode keluar 0. Tes yang dilewati karena `TEST_DATABASE_URL` kosong tidak dihitung lolos.

## Database

- Postgres lokal di `127.0.0.1:55434`, container `wedding-postgres`. Nyalakan dengan `kiri start wedding-postgres`. Bila container-nya belum ada, ikuti `README.md`.
- Tes hanya memakai `TEST_DATABASE_URL`, yaitu `wedding_test`. **Tes menghapus seluruh skema `public`** di sana. Jangan mengarahkannya ke `wedding` atau database online.
- Berkas tes yang memakai database berjalan paralel secara bawaan. Bila ada lebih dari satu, tambahkan `--test-concurrency=1` agar tidak saling menghapus.
- Data di `wedding` adalah milik pemilik. Jangan diubah tanpa izin.
- `db/postgres.sql` tidak bisa dijalankan ulang pada database berisi. Perubahan skema membutuhkan berkas SQL terpisah yang aman bagi data lama, dan `db/postgres.sql` ikut diperbarui agar database kosong mendapat hasil yang sama.

## Konvensi

- Tiru `server/invitations.js`: dependency dioper lewat parameter agar bisa diuji tanpa database, dan respons memakai `Response`.
- Query selalu berparameter. Operasi yang harus utuh atau perlu penguncian ditulis sebagai fungsi SQL.
- Route API baru harus berjalan di Vercel (`api/`) dan di server pengembangan (`vite.config.js`).
- Tes API meniru `tests/invitations.test.mjs`. Tes SQL meniru `tests/database.test.mjs`.
- Ikuti gaya berkas sekitarnya: ES module, tanpa titik koma, kutip tunggal, indentasi dua spasi.
- Komentar hanya untuk alasan yang tidak terlihat dari kode.
- Tampilan undangan mengutamakan layar HP.

## Keamanan yang harus tetap berlaku

- Detail, foto, dan RSVP hanya untuk sesi yang diperiksa di server pada setiap permintaan.
- Kode akses dan token sesi hanya disimpan sebagai hash. Kode asli tampil sekali saat dibuat.
- Tautan salah, kode salah, dan undangan nonaktif memberi respons yang sama.
- `POST` memeriksa `Origin`, `Content-Type`, dan ukuran body.
- Cookie sesi `HttpOnly`, `SameSite=Lax`, dan `Secure` di produksi. Respons API `no-store`.
- Nama dan kuota tamu berasal dari database, bukan dari browser.

## Larangan

- Jangan memasukkan ke Git: nama tamu, tautan atau kode undangan, detail acara asli, foto pribadi, nomor rekening, password, atau `.env*` selain `.env.example`.
- Jangan membaca atau mencetak isi `.env.local` dan `../secrets/`. Memuatnya lewat `--env-file` boleh.
- Jangan memberi awalan `VITE_` pada rahasia, karena nilainya ikut terkirim ke browser.
- Jangan menambah dependency tanpa persetujuan pemilik.
- Jangan push atau deploy. Syarat produksi di `README.md` belum terpenuhi.
- Jangan menerapkan `db/postgres.sql` ke Supabase, karena berkas itu tidak mengaktifkan RLS.
- Git dijalankan pemilik. Agen tidak commit kecuali diminta langsung.
