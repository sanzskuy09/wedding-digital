# Undangan Ihsan & Syifa

Undangan Vue 3 untuk Vercel. Tamu membuka tautan unik dan memasukkan kode akses yang dikirim terpisah. Nama dan kuota berasal dari Supabase. Kuota 1–3 orang sudah termasuk penerima.

## Kelola daftar tamu

Di Supabase **SanzProject → SQL Editor**, jalankan:

```sql
select
  'https://invitation-ihsan-syifa.vercel.app/?invite=' || invite_link as tautan,
  access_code as kode_akses
from public.wedding_issue_invitation('Aziz & Partner', 2);
```

Gunakan kuota 1 untuk sendiri, 2 untuk pasangan, dan maksimal 3 untuk keluarga. Jalankan sekali per undangan. Salin tautan dan kode dari hasil SQL, lalu kirim sebagai dua pesan WhatsApp. Kode disimpan sebagai hash. Jika kode hilang atau tersebar, nonaktifkan undangan lama lalu buat yang baru.

- **Table Editor → wedding_invitations** untuk melihat daftar, menyesuaikan kuota, atau menonaktifkan undangan dengan mengubah `active` menjadi `false`. Untuk perubahan kuota pada RSVP yang telah diterima, minta penerima memperbarui konfirmasinya.
- **Table Editor → rsvps** untuk melihat konfirmasi. Satu `invitation_id` memiliki satu RSVP yang bisa diperbarui oleh penerima. RSVP lama tanpa `invitation_id` tetap tersimpan.
- Sesi berlaku 7 hari pada browser yang digunakan dan diperiksa kembali untuk detail, foto, dan RSVP. Setelah kedaluwarsa, masukkan kembali kode akses.

## Konfigurasi dan rilis

1. Pada project baru, terapkan `supabase/schema.sql` lebih dulu. Pada SanzProject tabel `rsvps` sudah ada. Terapkan `supabase/guest-access.sql` sekali untuk menambahkan daftar tamu, sesi, dan fungsi server.
2. Deploy Edge Function `wedding-access` dari `supabase/functions/wedding-access/index.ts` dengan `verify_jwt = false`. Fungsi memeriksa pasangan tautan dan kode atau sesi sebelum bekerja, lalu menggunakan kredensial internal Supabase untuk memanggil RPC yang tidak dapat diakses role tamu.
3. Di server Vercel, gunakan `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY`. Isi detail asli dengan `INVITATION_DETAILS_JSON` dalam bentuk seperti `server/invitation-details.js` dan `demo: false`. Konfigurasi bawaan berisi data contoh. Foto contoh ada di `server/private-images`; simpan foto pribadi di penyimpanan privat karena repo GitHub bersifat publik.
4. Terbitkan satu undangan uji, periksa akses detail dan RSVP lewat deployment Vercel, dan siapkan daftar tamu sebelum aktivasi produksi. Setelah beralih, terapkan `supabase/enable-private-rsvp.sql` untuk menutup jalur kirim langsung yang dipakai deployment lama.
5. Tautan akses lama dengan `?for=` atau `?to=` harus diganti. Jika detail asli pernah dipublikasikan lewat deployment lama atau GitHub, tinjau akses ke salinan tersebut sebelum membagikan undangan privat.

`npm run dev` memerlukan Node.js 22.13+ dan konfigurasi project uji di `.env.local`. Jalankan `node --test tests/*.test.mjs` dan `npm run build` untuk memeriksa aplikasi. Uji aturan database dengan `tests/guest-access.sql` pada database sementara sesudah menerapkan skema dan `enable-private-rsvp.sql`.

Foto contoh oleh Alexander Mass dan Camila Cordeiro / Unsplash. Musik bersifat opsional: satu file `.m4a` di `src/assets/` diputar saat tamu mengetuk “Buka pesan”, dan ikon musik menjeda atau melanjutkannya. File itu tidak masuk Git karena repo publik; tanpa file, ikon musik tidak tampil. Kutipan QS. Ar-Rum 30:21 bersumber dari https://quran.com/id/bangsa-romawi/21.
