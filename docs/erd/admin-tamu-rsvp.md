# ERD: admin tamu dan RSVP

| | |
|---|---|
| Versi | 1.1 |
| Tanggal | 2026-12-28 |
| Status | **Disetujui** |
| Penyetuju | Pemilik, 2026-12-28 |
| Sumber | `docs/fsd/admin-tamu-rsvp.md` versi 1.0, `db/postgres.sql` |
| Struktur | `admin-tamu-rsvp.dbml` |
| Database | PostgreSQL 18 |

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 2026-12-28 | Draf pertama |
| 0.2 | 2026-12-28 | Perbaikan dari tinjauan pertama: `revision` untuk bentrok, jam setelah kunci, batas waktu bersamaan, sesi saat password diganti, pembatalan |
| 0.3 | 2026-12-28 | Perbaikan dari tinjauan kedua: keterbatasan kode lama setelah pembatalan biasa |
| 1.0 | 2026-12-28 | Disetujui pemilik, termasuk keputusan K1 dan K2 |
| 1.1 | 2026-12-28 | Tambah `wedding_invitations.code_revision`, disetujui pemilik lewat contract P3 (K3). Belum ada skema yang diterapkan |

## 1. Ringkasan

| Tabel | Status | Perubahan |
|---|---|---|
| `wedding_groups` | Baru | Kelompok tamu |
| `wedding_admin_sessions` | Baru | Sesi admin |
| `wedding_settings` | Baru | Satu baris: batas waktu RSVP dan pembatasan masuk admin |
| `wedding_invitations` | Berubah | Tambah `group_id`, `sent`, `code_revision` |
| `rsvps` | Berubah | Tambah `filled_by_admin`, `revision`, `updated_at` |
| `wedding_sessions` | Tetap | - |

Tidak ada kolom yang dihapus, diganti nama, atau diganti tipenya.

```mermaid
erDiagram
  wedding_groups |o--o{ wedding_invitations : "mengelompokkan"
  wedding_invitations |o--o| rsvps : "dijawab dengan"
  wedding_invitations ||--o{ wedding_sessions : "dibuka lewat"
  wedding_admin_sessions
  wedding_settings
```

`wedding_admin_sessions` dan `wedding_settings` tidak berelasi karena adminnya hanya satu (BR-01).

## 2. Penjelasan tabel

### `wedding_groups`

- Rujukan: BR-10, BR-11.
- Dijaga database: nama unik tanpa membedakan huruf besar dan kecil, panjang 1 sampai 50, tanpa spasi tepi.
- Hapus: `restrict`. Kelompok yang masih dipakai tidak bisa dihapus, dan FSD tidak menyediakan penghapusan.

### `wedding_invitations`

- Rujukan: BR-05 sampai BR-18, BR-29.
- `group_id` satu kolom, jadi satu undangan paling banyak satu kelompok (BR-11).
- `sent` hanya ya atau tidak, karena FSD tidak meminta waktu pengiriman (BR-16).
- Nama tidak unik, karena nama ganda hanya diperingatkan (BR-08).
- Membuat kode baru mengubah `code_hash`, `code_revision`, `sent`, `failed_attempts`, dan `retry_after` dalam satu perintah. Sesi tamu lama gugur karena salinan `code_hash`-nya tidak cocok lagi (BR-13, BR-14).

### `rsvps`

- Rujukan: BR-07, BR-19 sampai BR-24, BR-34, BR-35.
- Dijaga database: satu RSVP per undangan (`unique`), hadir 1 sampai 3 orang, tidak hadir 0 orang.
- `filled_by_admin` mencatat pengisi terakhir (BR-20, BR-21).
- `revision` bertambah 1 pada setiap simpanan, dari tamu maupun admin, walau isinya sama. Ini penanda bentrok (BR-22). Jam tidak dipakai, karena bisa mundur atau kembar.
- `updated_at` hanya untuk ditampilkan di rincian tamu.
- Belum menjawab berarti tidak ada baris. "Melebihi kuota" dihitung dari `guests > quota`. Keduanya tidak disimpan.

### `wedding_sessions`

Tidak berubah. Undangan nonaktif tidak menghapus sesi, tetapi setiap permintaan memeriksa `active` (BR-17).

### `wedding_admin_sessions`

- Rujukan: BR-02, BR-04.
- `expires_at` diisi 24 jam setelah masuk. Keluar menghapus barisnya.
- `credential_hash` membuat semua sesi gugur saat password diganti, seperti `code_hash` pada sesi tamu.
- Hash password dibuat dengan salt acak baru setiap kali diganti, termasuk bila password-nya sama. Nilai lama tidak dipasang kembali, karena sesi lama yang belum dibersihkan bisa cocok lagi.
- Saat admin berhasil masuk, sesi yang kedaluwarsa dan sesi dengan `credential_hash` lain dihapus.

### `wedding_settings`

- Rujukan: BR-03, BR-25 sampai BR-28.
- `check (id)` dan kunci utama menjamin paling banyak satu baris. Baris itu dibuat bersama tabelnya.
- `rsvp_deadline` bertipe tanggal. RSVP ditutup pada pukul 00.00 WIB hari berikutnya: `(rsvp_deadline + 1)::timestamp at time zone 'Asia/Jakarta'`.
- Kesalahan kelima mengembalikan hitungan ke 0 dan mengisi `admin_retry_after`, sama dengan pola kode tamu. Karena itu hitungan tersimpan 0 sampai 4.

Tidak ada indeks baru selain nama kelompok. Dashboard memuat semua undangan sekaligus, yang jumlahnya ratusan, sehingga indeks untuk nama, kelompok, atau status tidak mempercepat apa pun.

## 3. Bersamaan dan penguncian

Setiap fungsi di bawah lebih dulu mengunci dalam perintah tersendiri, baru membaca data lain dan menyimpan. Undangan dan pembatasan masuk dikunci dengan `for update`. Fungsi simpan RSVP tamu yang sekarang menggabungkan kunci dan pemeriksaan sesi, sehingga ikut dipisah. Pemeriksaan kuota tidak boleh digabung dalam satu `update` dengan subquery ke `rsvps`, karena subquery itu bisa membaca keadaan sebelum kunci didapat.

| Kejadian | Baris yang dikunci | Hasil |
|---|---|---|
| Admin mengubah kuota, tamu mengirim RSVP | Undangan | Yang kedua melihat hasil yang pertama, lalu ditolak bila melebihi kuota (BR-06, BR-07) |
| Admin dan tamu menyimpan RSVP | Undangan | `revision` dibandingkan dengan nilai saat formulir dibuka. Bila berbeda, simpanan admin ditolak (BR-22) |
| RSVP pertama dikirim saat formulir admin terbuka | Undangan | Admin membawa keterangan "belum ada RSVP", dan ditolak bila barisnya sudah ada (BR-22) |
| Undangan dinonaktifkan atau kodenya diganti saat RSVP dikirim | Undangan | Status aktif, kode, dan sesi diperiksa setelah kunci didapat (BR-13, BR-17, BR-24) |
| Beberapa percobaan masuk bersamaan | `wedding_settings` | `admin_retry_after` diperiksa setelah kunci didapat, sehingga hitungan tidak terlewat (BR-03) |
| Admin mengubah batas waktu saat RSVP tamu dikirim | Undangan, lalu `wedding_settings` dengan `for share` | Simpanan tamu memakai batas waktu lama atau baru secara utuh, sesuai urutan kunci (BR-26, BR-28) |
| Dua layar admin menyimpan RSVP | Undangan | Sama dengan admin lawan tamu (BR-22) |
| Dua permintaan kode baru, atau permintaan lama yang terlambat diproses | Undangan | `code_revision` dibandingkan dengan nilai yang dilihat admin. Bila berbeda, permintaan ditolak dan kode yang berlaku tidak berubah (BR-13) |

Urutan kunci selalu undangan dulu, baru `wedding_settings`, agar tidak saling menunggu. Pembatasan masuk, batas waktu RSVP, dan `updated_at` memakai `clock_timestamp()` setelah semua kunci didapat, karena `now()` berhenti di awal transaksi. RSVP ditolak bila jam itu sama dengan atau melewati waktu penutupan.

## 4. Aturan yang dijaga fungsi SQL atau kode

| Aturan | Penjaga |
|---|---|
| BR-03, BR-06, BR-07, BR-13, BR-14, BR-17, BR-20 sampai BR-24, BR-26, BR-27, BR-35 | Fungsi SQL, karena menyangkut beberapa tabel, waktu, atau pelaku |
| BR-02, BR-04, BR-08, BR-09, BR-12, BR-15, BR-18, BR-28 sampai BR-34, BR-36, BR-37 | Kode server dan layar |

- Pemilik masih bisa mengubah kuota langsung lewat SQL dan melewati BR-06. Dashboard menampilkannya sebagai "Melebihi kuota".
- BR-06 hanya diperiksa saat nilai kuota berubah, agar nama undangan lama yang melebihi kuota tetap bisa diperbaiki (BR-35).

## 5. Data pribadi dan rahasia

| Data | Perlindungan | Masa simpan |
|---|---|---|
| Nama, ucapan, kehadiran, nama kelompok | Hanya lewat server, setelah sesi diperiksa | Tanpa batas, dihapus manual (FSD bagian 9) |
| `link` | Hanya dikirim ke admin | Sama dengan undangan |
| `code_hash`, `token_hash`, `credential_hash` | Hanya hash, tidak pernah dikirim ke browser | Sesi admin 24 jam, sesi tamu 7 hari |
| Password admin | Hash dengan salt di environment server, tidak ada di database (lihat K1) | Sampai diganti |

Bila database produksi memakai Supabase, ketiga tabel baru wajib mengaktifkan RLS dan mencabut akses `public`, `anon`, dan `authenticated`, juga pada fungsi baru,, seperti `supabase/guest-access.sql`. Tanpa itu, isinya terbuka lewat Data API.

## 6. Perubahan pada data yang ada

Dilakukan dalam satu transaksi dengan `lock_timeout`, setelah `pg_dump`. Skema diterapkan lebih dulu, baru kode baru dijalankan.

1. Buat `wedding_groups`, `wedding_admin_sessions`, dan `wedding_settings` beserta satu barisnya.
2. Tambah `group_id`, `sent`, dan `code_revision` ke `wedding_invitations`. Undangan lama menjadi tanpa kelompok, belum terkirim (FSD bagian 8), dan `code_revision` 1.
3. Tambah `filled_by_admin`, `revision`, dan `updated_at` ke `rsvps`. RSVP lama dianggap diisi tamu, `revision` 1, dan waktunya kosong (lihat K2).
4. Perbarui fungsi simpan RSVP tamu agar mengisi ketiga kolom itu dan memeriksa batas waktu, dan fungsi baca undangan agar menyertakan batas waktu. Parameter kedua fungsi tetap, sehingga kode lama masih berjalan. Bila batas sudah lewat, kode lama menampilkan galat umum dan tidak menyimpan apa pun.
5. Perbarui `db/postgres.sql` agar database kosong mendapat hasil yang sama.

**Dampak:** tidak ada baris yang dihapus dan tidak ada nilai lama yang berubah. RSVP yang melebihi kuota dibiarkan (BR-35).

**Pembatalan:**

- **Biasa:** kembalikan kode aplikasi saja. Tabel, kolom, dan fungsi baru dibiarkan, sehingga batas waktu dan penanda bentrok tetap berlaku dan tidak ada data yang hilang. Dashboard tidak tersedia, dan undangan tidak menampilkan tanggal batas. Tamu yang mengirim setelah batas melihat galat umum, bukan keterangan bahwa RSVP sudah ditutup.
- **Penuh**, hanya dengan izin pemilik: hentikan aplikasi, jalankan `pg_dump`, pulihkan fungsi lama, lalu hapus kolom dan tabel baru dalam satu transaksi. Ini **menghapus** kelompok, status terkirim, tanda pengisi, waktu simpan, sesi admin, dan batas waktu, sehingga RSVP yang sudah ditutup terbuka lagi. Undangan dan jawaban RSVP tetap ada.

## 7. Keputusan pemilik

| No | Keputusan (2026-12-28) | Alasan |
|---|---|---|
| K1 | Hash password admin disimpan di environment server, bukan di database | FSD tidak menyediakan ganti password dari dashboard, dan isi database yang bocor tidak memuat hash password |
| K2 | Waktu simpan RSVP lama tampil sebagai "Belum tercatat" | `created_at` hanya mencatat pengiriman pertama, dan keliru bila tamu pernah mengubah jawabannya |
| K3 | Kolom `code_revision` ditambahkan | Mencegah permintaan kode yang tertahan membatalkan kode yang sudah disalin admin |

Pertanyaan terbuka: tidak ada.
