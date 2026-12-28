# Rencana dashboard admin

Status: Draf, 2026-12-28. Bahan untuk `/fsd`, bukan rencana eksekusi. Rencana per task dibuat di tahap 1 `/pipeline`.

Label: **[Pemilik]** diminta pemilik. **[Usulan]** belum disetujui.

## Tujuan

- [Pemilik] Satu dashboard untuk memantau RSVP, mengelola tamu undangan, dan mengelola konten undangan.
- [Pemilik] Hanya ada satu admin, yaitu pemilik sendiri.

## Kondisi sekarang

| Bagian | Sekarang | Akibat untuk dashboard |
|---|---|---|
| Tamu | `wedding_invitations`, ditambah lewat SQL `wedding_issue_invitation` | Tabel dan fungsi bisa dipakai ulang |
| Kode akses | Hanya hash yang disimpan, kode tampil sekali | Kode hilang harus diganti. Sesi lama ikut tidak berlaku |
| RSVP | `rsvps`, satu per undangan, bisa diperbarui tamu | Cukup dibaca. Tidak ada kolom waktu perubahan |
| Detail acara | `INVITATION_DETAILS_JSON` di Vercel, atau contoh di `server/invitation-details.js` | Harus pindah ke database agar bisa diedit |
| Teks chat, dresscode, ayat | Tertulis langsung di `src/views/HomeView.vue` | Tiap teks yang ingin diedit harus dipindah dulu |
| Foto | Dua berkas di `server/private-images` | Unggah foto butuh penyimpanan privat |
| Login admin | Belum ada | Harus dibuat, terpisah dari sesi tamu |

## Pembagian kerja [Usulan]

### Modul 1: tamu dan RSVP

- Login dan logout satu admin, dengan pembatasan percobaan yang salah
- Ringkasan: jumlah undangan, hadir (undangan dan orang), tidak hadir, belum menjawab
- Daftar tamu: cari nama, filter status, lihat ucapan
- Tambah tamu, ubah nama dan kuota, aktifkan atau nonaktifkan
- Setelah tambah tamu: salin pesan tautan dan pesan kode secara terpisah
- Buat kode baru, dengan peringatan bahwa kode lama tidak berlaku

### Modul 2: konten

- Detail acara: tanggal, lokasi, peta, jadwal, nama mempelai, rekening
- Teks chat dan dresscode, sesuai jawaban pertanyaan 1
- [Pemilik] Bunyi pesan WhatsApp untuk tautan dan kode. Modul 1 memakai teks tetap
- Pratinjau sebelum disimpan
- Foto, sesuai jawaban pertanyaan 2

Modul 1 didahulukan karena datanya sudah siap dan tidak bergantung pada modul 2.

### Di luar ruang lingkup

Banyak admin, reset password lewat email, impor Excel, kirim WhatsApp otomatis, check-in QR, hapus tamu permanen (pakai nonaktif).

## Arah teknis [Usulan]

- Tetap di aplikasi Vue, Vercel Function, dan Postgres yang ada. Tanpa dependency baru untuk modul 1.
- Halaman admin menjadi entri terpisah, agar kodenya tidak ikut terunduh oleh tamu.
- API admin terpisah dari `api/invitation.js`, dengan pemeriksaan sesi di server pada setiap permintaan.
- Hash password admin di environment server. Sesi dan hitungan percobaan login di database, karena memori Vercel Function tidak tetap.
- Perubahan skema berupa berkas tambahan yang aman bagi data lama. `db/postgres.sql` hanya untuk database kosong.
- Server pengembangan di `vite.config.js` juga harus melayani API admin.

## Risiko

- Dashboard membuka semua nama tamu dan ucapan. Login wajib masuk `security-review`.
- Repo publik: password, detail acara asli, foto pribadi, dan nama tamu tidak boleh masuk Git.
- Menurunkan kuota di bawah jumlah RSVP yang sudah masuk belum punya aturan.
- Database masih di laptop. Pengembangan bisa berjalan, tetapi deploy menunggu database online.

## Urutan pipeline

| # | Langkah | Hasil | Berhenti untuk |
|---|---|---|---|
| 0 | Susun `AGENTS.md` | Aturan project, perintah tes, larangan | Pemeriksaan pemilik |
| 1 | `/fsd` modul 1 | `docs/fsd/admin-tamu-rsvp.md` | Persetujuan |
| 2 | `/erd` modul 1 | `docs/erd/admin-tamu-rsvp.*` | Persetujuan |
| 3 | `/api-contract` modul 1 | `docs/contracts/admin-tamu-rsvp.md` | Persetujuan |
| 4 | `/pipeline` modul 1 | Kode, tes, tinjauan | Persetujuan rencana, laporan akhir |
| 5 | Ulangi 1 sampai 4 untuk modul 2 | Kelola konten | Sama |
| 6 | Pilih database online, uji di Preview, lalu Production | Dashboard bisa dibuka dari HP | Persetujuan deploy |

## Pertanyaan terbuka

1. Konten apa yang ingin diedit? Usulan: detail acara, rekening, dan dresscode. Teks chat dan ayat tetap di kode.
2. Perlu unggah foto dari dashboard? Usulan: tidak di versi pertama.
3. Kuota diturunkan di bawah jumlah RSVP: ditolak, atau tamu diminta konfirmasi ulang? Usulan: ditolak dengan pesan jelas.
4. Ada batas waktu tamu mengubah RSVP?
5. Database online: Postgres terkelola, VPS, atau Supabase?
