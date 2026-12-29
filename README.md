# Undangan Ihsan & Syifa

Undangan Vue 3 untuk Vercel. Tamu membuka tautan unik dan memasukkan kode akses yang dikirim terpisah. Nama dan kuota berasal dari Postgres. Kuota 1–3 orang sudah termasuk penerima.

## Kelola daftar tamu

Buka `/admin.html` pada situs, lalu masuk dengan password admin. Dashboard menyediakan ringkasan, pengelolaan tamu dan kelompok, batas RSVP, serta dua pesan WhatsApp yang disalin terpisah. Bila kode hilang atau tersebar, buat kode baru dari rincian tamu; kode lama dan sesi tamu menjadi tidak berlaku.

Untuk banyak tamu, pilih **Impor Excel/CSV** dan gunakan berkas `.xlsx` atau `.csv` dengan judul kolom `Nama`, `Kuota` (1 sampai 3, kosong berarti 1), dan `Kelompok` (boleh kosong), maksimal 500 tamu per berkas. Kode akses hanya tersedia sekali, jadi unduh berkas tautan dan kode sebelum menutup panel. Berkas itu berisi kode asli: simpan di luar repo dan hapus setelah dikirim.

Sebagai cadangan, buat undangan lewat SQL dari folder `invitation/`:

```sh
set -a; . ./.env.local; set +a
psql "$DATABASE_URL"
```

Lalu jalankan:

```sql
select
  'https://invitation-ihsan-syifa.vercel.app/?invite=' || invite_link as tautan,
  access_code as kode_akses
from public.wedding_issue_invitation('Aziz & Partner', 2);
```

Gunakan kuota 1 untuk sendiri, 2 untuk pasangan, dan maksimal 3 untuk keluarga. Jalankan sekali per undangan. Salin tautan dan kode dari hasil SQL, lalu kirim sebagai dua pesan WhatsApp. Kode disimpan sebagai hash. Jika kode hilang atau tersebar, buat kode baru melalui dashboard.

- Tabel `wedding_invitations` (lewat `psql` atau aplikasi database apa pun) untuk melihat daftar, menyesuaikan kuota, atau menonaktifkan undangan dengan mengubah `active` menjadi `false`. Untuk perubahan kuota pada RSVP yang telah diterima, minta penerima memperbarui konfirmasinya.
- Tabel `rsvps` untuk melihat konfirmasi. Satu `invitation_id` memiliki satu RSVP yang bisa diperbarui oleh penerima. RSVP lama tanpa `invitation_id` tetap tersimpan.
- Sesi berlaku 7 hari pada browser yang digunakan dan diperiksa kembali untuk detail, foto, dan RSVP. Setelah kedaluwarsa, masukkan kembali kode akses.

## Konfigurasi database

Jalankan dari folder `invitation/`. Perintah memakai Kiri (sama dengan Docker).

Buat container. Jika container terhapus, cukup ulangi blok ini saja; role, database, dan data masih ada di volume.

```sh
kiri run -d --name wedding-postgres --restart unless-stopped \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" \
  -p 127.0.0.1:55434:5432 -v wedding-postgres-data:/var/lib/postgresql postgres:18
until kiri exec wedding-postgres pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done
```

Hanya untuk pertama kali (volume masih kosong). Blok ini berhenti jika `.env.local` sudah ada atau salah satu langkah gagal:

```sh
(
set -e
test ! -e .env.local || { echo ".env.local sudah ada; tidak ada yang diubah"; exit 1; }
PW=$(openssl rand -hex 24)
kiri exec -i wedding-postgres psql -U postgres -v ON_ERROR_STOP=1 <<SQL
create role wedding_app login password '$PW';
create database wedding owner wedding_app;
create database wedding_test owner wedding_app;
revoke connect on database wedding, wedding_test from public;
SQL
( umask 077; printf 'DATABASE_URL=postgres://wedding_app:%s@127.0.0.1:55434/wedding\nTEST_DATABASE_URL=postgres://wedding_app:%s@127.0.0.1:55434/wedding_test\n' "$PW" "$PW" > .env.local )
set -a; . ./.env.local; set +a
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/postgres.sql
)
```

Data disimpan di volume `wedding-postgres-data` dan tetap ada walau container dihapus. Backup (simpan di luar repo, berisi nama tamu):

```sh
pg_dump "$DATABASE_URL" -Fc -f <lokasi di luar repo>
```

Untuk database berisi, pemilik melakukan backup dan menerapkan migrasi sebelum menjalankan kode baru:

```sh
pg_dump "$DATABASE_URL" -Fc -f <lokasi di luar repo>
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/admin-tamu-rsvp.sql
```

Pembatalan biasa mengembalikan kode aplikasi lama saja; skema baru dan batas RSVP tetap berlaku. Pembatalan penuh memerlukan izin pemilik, penghentian aplikasi dan backup baru, lalu pemulihan fungsi lama dan penghapusan kolom serta tabel baru; kelompok, status terkirim, tanda pengisi, waktu simpan, sesi admin, dan batas RSVP akan hilang.

Untuk server lokal, buat password admin dengan perintah ini. Hash-nya langsung tersimpan di `.env.local`, dan password tampil sekali:

```sh
npm run seed:admin
```

Untuk environment lain, misalnya Vercel, buat hash-nya saja lalu simpan sebagai `ADMIN_PASSWORD_HASH`:

```sh
read -rs PW; printf %s "$PW" | node scripts/admin-password.mjs; unset PW
```

Untuk mengganti password, buat hash baru dan muat ulang server atau deployment. Semua sesi admin lama berakhir.

Isi detail acara asli dengan `INVITATION_DETAILS_JSON` dalam bentuk seperti `server/invitation-details.js` dan `demo: false`. Konfigurasi bawaan berisi data contoh. Foto contoh ada di `server/private-images`; simpan foto pribadi di penyimpanan privat karena repo GitHub bersifat publik. Tautan akses lama dengan `?for=` atau `?to=` harus diganti. Jika detail asli pernah dipublikasikan lewat deployment lama atau GitHub, tinjau akses ke salinan tersebut sebelum membagikan undangan privat.

## Produksi

**Jangan push atau deploy kode ini sebelum salah satu pilihan di bawah selesai.** Vercel tidak bisa menjangkau `127.0.0.1` di laptop, jadi situs yang online akan error 503. Isi `ADMIN_PASSWORD_HASH` di Vercel dan gunakan `DATABASE_URL` yang bisa dijangkau Vercel:

1. **Postgres terkelola atau VPS**: buat database, terapkan `db/postgres.sql`, terbitkan undangan di sana, isi `DATABASE_URL` (dengan TLS) di Vercel, uji di Preview, baru Production.
2. **Sementara tetap di Supabase**: isi `DATABASE_URL` Vercel dengan Transaction pooler Supabase (port 6543). Fungsi SQL-nya sama. Uji di Preview dulu, terutama TLS.

Bila memakai Supabase, aktifkan RLS dan cabut akses `public`, `anon`, dan `authenticated` pada tabel dan fungsi baru sesuai ERD bagian 5; `db/admin-tamu-rsvp.sql` tidak melakukannya. `db/postgres.sql` tidak mengaktifkan RLS, jadi jangan diterapkan ke project Supabase (tabel akan terbuka lewat Data API). Jangan membuka Postgres laptop ke internet: undangan mati setiap laptop tidur, dan data tamu ikut terekspos.

Folder `supabase/` (beserta `tests/guest-access.sql`) hanya arsip untuk deployment lama yang masih berjalan di Supabase.

## Pengembangan

`npm run dev` memerlukan Node.js 22.13+ dan `DATABASE_URL` di `.env.local`. Periksa aplikasi dengan:

```sh
node --env-file=.env.local --test --test-concurrency=1 tests/*.test.mjs
npm run build
node scripts/verify-build.mjs
```

Test database mengosongkan `TEST_DATABASE_URL`; nama databasenya harus berakhiran `_test`.

Foto contoh oleh Alexander Mass dan Camila Cordeiro / Unsplash. Musik bersifat opsional: satu file `.m4a` di `src/assets/` diputar saat tamu mengetuk “Buka pesan”, dan ikon musik menjeda atau melanjutkannya. File itu tidak masuk Git karena repo publik; tanpa file, ikon musik tidak tampil. Kutipan QS. Ar-Rum 30:21 bersumber dari https://quran.com/id/bangsa-romawi/21.
