# API contract: admin tamu dan RSVP

| | |
|---|---|
| Versi | 1.0 |
| Tanggal | 2026-12-28 |
| Status | **Disetujui** |
| Penyetuju | Pemilik, 2026-12-28 |
| Sumber | `docs/fsd/admin-tamu-rsvp.md` 1.0, `docs/erd/admin-tamu-rsvp.md` 1.1, `server/invitations.js` |

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 2026-12-28 | Draf pertama |
| 0.2 | 2026-12-28 | Perbaikan dari tinjauan pertama: permintaan bersamaan, akibat tiap operasi, sesi saat password diganti, `id` dari layar, pengecualian API tamu, tipe isian |
| 0.3 | 2026-12-28 | Perbaikan dari tinjauan kedua: `id` pada `guest-update`, halaman tamu yang terbuka saat batas lewat, pertanyaan P3 |
| 1.0 | 2026-12-28 | Disetujui pemilik, termasuk P1 sampai P3. `codeRevision` dan `code_conflict` ditambahkan |

## 1. Konvensi

Berlaku untuk API admin dan API baru berikutnya. API tamu mengikuti alamat, method, cache, dan format waktu yang sama, tetapi validasi body dan format galatnya tetap seperti sekarang (bagian 4).

- **Alamat:** satu alamat per pelaku, dengan operasi di parameter `route`. Tamu: `/api/invitation?route=...`. Admin: `/api/admin?route=...`.
- **Method:** `GET` untuk membaca, `POST` untuk semua tindakan.
- **Body:** hanya untuk `POST`. Objek JSON, `Content-Type: application/json`, maksimal 8192 byte. Tindakan tanpa isian mengirim `{}`. Isian yang tidak dikenal diabaikan.
- **Penamaan:** isian JSON memakai `camelCase`, dipetakan dari `snake_case` di ERD. Nilai enum sama dengan ERD.
- **Teks:** spasi tepi dibuang sebelum diperiksa. Panjang dihitung per karakter Unicode, sama dengan `char_length` di database.
- **Waktu kejadian:** ISO 8601 UTC, misalnya `2027-01-10T03:15:00.000Z`. Layar menampilkannya dalam WIB.
- **Tanggal tanpa jam:** `YYYY-MM-DD`, dibaca sebagai tanggal WIB.
- **Pagination:** tidak ada. Data dimuat sekaligus karena jumlah undangan ratusan.
- **Cache:** semua respons `Cache-Control: private, no-store` dan `X-Content-Type-Options: nosniff`.
- **Tanpa CORS:** API hanya untuk halaman di alamat yang sama.

### Galat

```json
{ "error": "Nama harus diisi, maksimal 100 karakter.", "code": "invalid_input" }
```

`error` adalah teks bahasa Indonesia yang boleh langsung ditampilkan. `code` dipakai layar untuk menentukan tindakan. API tamu yang lama hanya mengirim `error`, kecuali yang disebut di bagian 4.

Pemeriksaan dilakukan berurutan, dan yang pertama gagal menjadi respons. Urutan 3 sampai 6 hanya untuk `POST`:

| Urutan | Status | `code` | Pemicu |
|---|---|---|---|
| 1 | 404 | `not_found` | `route` tidak dikenal |
| 2 | 405 | `method_not_allowed` | Method salah. Header `Allow` berisi yang benar |
| 3 | 403 | `forbidden_origin` | `Origin` tidak ada, atau bukan alamat situs |
| 4 | 415 | `unsupported_type` | `Content-Type` bukan JSON |
| 5 | 413 | `too_large` | Body lebih dari 8192 byte |
| 6 | 400 | `invalid_input` | Body bukan objek JSON |
| 7 | 401 | `unauthenticated` | Tidak ada sesi admin yang sah. Tidak berlaku untuk `login` |
| 8 | 400 | `invalid_input` | Isian tidak memenuhi batas |
| 9 | 404, 409, 429 | Lihat tiap operasi | Keadaan data |
| - | 503 | `unavailable` | Database atau konfigurasi server bermasalah. Pesannya umum, tanpa rincian teknis |

Galat 1 sampai 8 dan 503 berlaku untuk semua operasi admin, dan tidak diulang di bawah.

### Sesi admin

- Cookie `wedding_admin`, `HttpOnly`, `SameSite=Lax`, `Secure` di produksi, `Path=/api/admin`, `Max-Age=86400`. Token tidak pernah ada di body.
- Sesi berakhir 24 jam setelah masuk dan tidak diperpanjang oleh pemakaian (BR-04).
- Setiap permintaan memeriksa sesi terhadap password yang sedang berlaku. Setelah password diganti, semua sesi lama mendapat 401 (BR-04).
- Cookie tamu `wedding_session` diabaikan di `/api/admin`, dan cookie admin tidak membuka undangan.
- Pada respons 401 `unauthenticated`, layar kembali ke halaman masuk dan membuang data tamu yang sudah dimuat.

### Permintaan bersamaan

Mengikuti ERD bagian 3. Setiap tindakan berhasil seluruhnya atau tidak mengubah apa pun. Pemeriksaan keadaan data (urutan 9) dilakukan setelah penguncian, pada data terbaru, bersama penyimpanannya. Hasilnya sama seperti bila permintaan diproses satu per satu:

| Bersamaan | Hasil |
|---|---|
| Kuota diturunkan ke 2, dan RSVP 3 orang | Tepat satu berhasil. Yang lain mendapat `quota_below_rsvp` atau galat kuota |
| Dua simpanan RSVP admin dengan `revision` sama, termasuk `null` | Tepat satu berhasil. Yang lain mendapat `rsvp_conflict` |
| RSVP tamu, dan simpanan RSVP admin | Bila tamu lebih dulu, admin mendapat `rsvp_conflict`. Bila admin lebih dulu, keduanya tersimpan berurutan |
| RSVP tamu, dan undangan dinonaktifkan atau kode diganti | Bila perubahan admin lebih dulu, RSVP tamu ditolak 401 |
| Dua `guest-code` dengan `codeRevision` sama | Tepat satu berhasil. Yang lain mendapat `code_conflict` |
| RSVP tamu, dan batas waktu diubah | RSVP diperiksa dengan batas lama atau baru secara utuh |

Selain RSVP dan kode, simpanan terakhir berlaku (BR-36). Pembatasan masuk dan batas waktu memakai jam server setelah penguncian.

## 2. Daftar operasi

| Method | Alamat | Tujuan | Status |
|---|---|---|---|
| POST | `/api/admin?route=login` | Masuk | Baru |
| POST | `/api/admin?route=logout` | Keluar | Baru |
| GET | `/api/admin?route=dashboard` | Ringkasan, daftar tamu, kelompok, batas waktu | Baru |
| POST | `/api/admin?route=guest-create` | Tambah tamu | Baru |
| POST | `/api/admin?route=guest-update` | Ubah nama, kuota, kelompok | Baru |
| POST | `/api/admin?route=guest-active` | Aktifkan atau nonaktifkan | Baru |
| POST | `/api/admin?route=guest-sent` | Tandai atau batalkan terkirim | Baru |
| POST | `/api/admin?route=guest-code` | Buat kode baru | Baru |
| POST | `/api/admin?route=guest-rsvp` | Isi RSVP atas nama tamu | Baru |
| POST | `/api/admin?route=group-create` | Tambah kelompok | Baru |
| POST | `/api/admin?route=group-update` | Ganti nama kelompok | Baru |
| POST | `/api/admin?route=deadline` | Atur batas waktu RSVP | Baru |
| GET | `/api/invitation?route=details` | Undangan tamu | Berubah |
| POST | `/api/invitation?route=rsvp` | RSVP tamu | Berubah |

`unlock` dan `photo` di API tamu tidak berubah. Pencarian dan filter dilakukan layar dari data `dashboard`, sehingga tidak ada parameternya.

Setelah tindakan yang berhasil, layar memanggil `dashboard` lagi (BR-33). Karena itu respons tindakan hanya memuat hal yang tidak ada di `dashboard`.

## 3. API admin

Semua operasi hanya untuk admin. Admin boleh mengakses semua undangan. `id` pada body adalah `wedding_invitations.id` atau `wedding_groups.id`, berupa UUID.

### 3.1 `POST login`

Rujukan: BR-01, BR-03, BR-04.

| Isian | Tipe | Wajib | Batas |
|---|---|---|---|
| `password` | string | Ya | Tidak kosong. Spasi tepi tidak dibuang |

**200**, dengan cookie sesi baru:

```json
{ "loggedIn": true }
```

| Status | `code` | Pemicu |
|---|---|---|
| 401 | `invalid_password` | Password salah, termasuk kesalahan kelima |
| 429 | `login_limited` | Dalam masa 10 menit setelah kesalahan kelima, walau password benar |

- Isian kosong (400) tidak dihitung sebagai percobaan salah.
- Percobaan bersamaan dihitung satu per satu. Percobaan yang selesai diperiksa setelah pembatasan mulai mendapat 429, walau password benar.
- Respons tidak menyebut sisa percobaan.
- Masuk dari browser lain tidak mengakhiri sesi yang sudah ada.

### 3.2 `POST logout`

Rujukan: BR-04. Body `{}`. Mengakhiri sesi browser ini saja.

**200**, dengan cookie yang dihapus (`Max-Age=0`):

```json
{ "loggedOut": true }
```

### 3.3 `GET dashboard`

Rujukan: BR-29 sampai BR-35, FSD bagian 5.

**200:**

```json
{
  "summary": {
    "active": 4, "attending": 2, "attendingPeople": 5, "declined": 1,
    "unanswered": 1, "unsent": 3, "inactive": 1
  },
  "rsvpDeadline": "2027-01-31",
  "groups": [{ "id": "0b8f5c1e-6d0a-4c59-9a1e-2f4b7c3d9e10", "name": "Teman" }],
  "guests": [
    {
      "id": "5e2d7a40-1c3b-4f86-8d27-90ab12cd34ef",
      "name": "Budi & Pasangan",
      "quota": 2,
      "groupId": "0b8f5c1e-6d0a-4c59-9a1e-2f4b7c3d9e10",
      "active": true,
      "sent": true,
      "link": "0123456789abcdef0123456789abcdef",
      "codeRevision": 1,
      "rsvp": {
        "attendance": "yes",
        "guests": 2,
        "message": "Selamat ya!",
        "filledByAdmin": false,
        "revision": 3,
        "updatedAt": "2027-01-10T03:15:00.000Z"
      }
    }
  ]
}
```

Contoh memuat satu tamu saja, sehingga tidak sebanding dengan angka ringkasannya.

| Isian | Tipe | Arti |
|---|---|---|
| `summary.active` | integer | Undangan aktif. Sama dengan `attending + declined + unanswered` |
| `summary.attending`, `summary.declined`, `summary.unanswered` | integer | Undangan aktif yang hadir, tidak hadir, dan belum menjawab |
| `summary.attendingPeople` | integer | Jumlah orang pada RSVP hadir di undangan aktif |
| `summary.unsent` | integer | Undangan aktif yang belum terkirim |
| `summary.inactive` | integer | Undangan nonaktif. Tidak masuk hitungan lain |
| `rsvpDeadline` | tanggal atau `null` | `null` berarti tanpa batas |
| `groupId` | UUID atau `null` | `null` berarti tanpa kelompok |
| `link` | string, 32 heksadesimal | Isi parameter `invite`. Tautan lengkap disusun layar (bagian 5) |
| `codeRevision` | integer, mulai 1 | Dikirim balik saat admin membuat kode baru |
| `rsvp` | objek atau `null` | `null` berarti belum menjawab |
| `rsvp.attendance` | string | `yes` atau `no` |
| `rsvp.guests` | integer | 0 bila `no`. Bisa di atas kuota pada data lama (BR-35) |
| `rsvp.filledByAdmin` | boolean | Pengisi terakhir: `true` admin, `false` tamu |
| `rsvp.message` | string | String kosong berarti tanpa ucapan |
| `rsvp.revision` | integer, mulai 1 | Dikirim balik saat admin menyimpan RSVP |
| `rsvp.updatedAt` | waktu atau `null` | `null` berarti "Belum tercatat" (ERD K2) |

- `guests` urut nama A sampai Z tanpa membedakan huruf besar dan kecil, lalu undangan yang lebih dulu dibuat. `groups` urut nama A sampai Z.
- Undangan nonaktif ikut dikirim. RSVP lama tanpa undangan tidak dikirim (BR-34).
- Semua bagian respons berasal dari keadaan data pada saat yang sama.
- Layar memberi tanda "Melebihi kuota" bila `rsvp.guests > quota` (BR-35).
- Hash kode, status pembatasan salah kode, dan data sesi tidak dikirim.

### 3.4 `POST guest-create`

Rujukan: BR-05, BR-08, BR-11, BR-12.

| Isian | Tipe | Wajib | Batas |
|---|---|---|---|
| `id` | UUID versi 4 | Ya | Dibuat acak oleh layar sekali per formulir tambah tamu |
| `name` | string | Ya | 1 sampai 100 karakter |
| `quota` | integer | Ya | 1 sampai 3 |
| `groupId` | UUID atau `null` | Ya | `null` berarti tanpa kelompok |
| `allowDuplicate` | boolean | Tidak | Bawaan `false`. `true` setelah admin menyetujui peringatan nama ganda |

**201:**

```json
{
  "guest": {
    "id": "5e2d7a40-1c3b-4f86-8d27-90ab12cd34ef",
    "name": "Budi & Pasangan",
    "link": "0123456789abcdef0123456789abcdef"
  },
  "accessCode": "AB12-CD34-EF56"
}
```

| Status | `code` | Pemicu |
|---|---|---|
| 409 | `guest_exists` | `id` sudah dipakai, biasanya karena permintaan sebelumnya ternyata berhasil |
| 409 | `duplicate_name` | Nama sama dengan undangan lain, aktif atau nonaktif, dan `allowDuplicate` bukan `true` |
| 409 | `group_missing` | `groupId` tidak ada |

- `accessCode` hanya ada di respons ini dan `guest-code`. Layar tidak menyimpannya di browser dan tidak menulisnya ke log.
- Akibat: undangan baru aktif, belum terkirim, dan belum menjawab.
- Bila respons hilang, layar memuat ulang `dashboard` dan mencari `id` itu, bukan namanya. Bila ada, layar menawarkan `guest-code` untuk undangan tersebut (FSD 4.2). Bila tidak ada, admin mengirim ulang dengan `id` yang sama. `guest_exists` ditangani dengan cara yang sama.

### 3.5 `POST guest-update`

Rujukan: BR-05 sampai BR-09, BR-11, BR-35, BR-36.

Isian sama dengan `guest-create`, kecuali `id`: di sini `id` undangan yang diubah, berupa UUID versi apa pun. Semua isian dikirim, termasuk yang tidak berubah.

**200:**

```json
{ "saved": true }
```

| Status | `code` | Pemicu |
|---|---|---|
| 404 | `guest_missing` | Undangan tidak ada |
| 409 | `group_missing` | `groupId` tidak ada |
| 409 | `duplicate_name` | Sama dengan `guest-create`, hanya diperiksa bila nama berubah selain huruf besar dan kecilnya (P1) |
| 409 | `quota_below_rsvp` | Kuota berubah dan nilainya di bawah jumlah orang pada RSVP hadir |

- Akibat: hanya nama, kuota, dan kelompok yang berubah. Tautan, kode, sesi tamu, status, dan RSVP tetap (BR-09).
- Undangan lama yang melebihi kuota tetap bisa diubah nama dan kelompoknya selama kuotanya tidak diubah (BR-35).
- Bila ditolak, tidak ada isian yang tersimpan (BR-06).
- Simpanan terakhir berlaku bila dua layar menyimpan bersamaan (BR-36).

### 3.6 `POST guest-active`

Rujukan: BR-17, BR-18. Body: `id` (UUID, wajib) dan `active` (boolean, wajib).

**200** `{ "saved": true }`. Mengirim nilai yang sama tetap berhasil. **404** `guest_missing`.

- `false`: semua permintaan tamu ditolak mulai saat itu, termasuk dari sesi yang masih terbuka. Tautan, kode, dan RSVP tetap tersimpan.
- `true`: tautan, kode, dan RSVP yang sama berlaku lagi, dan RSVP kembali dihitung.

### 3.7 `POST guest-sent`

Rujukan: BR-16. Body: `id` (UUID, wajib) dan `sent` (boolean, wajib).

**200** `{ "saved": true }`. Mengirim nilai yang sama tetap berhasil. **404** `guest_missing`.

### 3.8 `POST guest-code`

Rujukan: BR-12, BR-13, BR-14. Body: `id` (UUID, wajib) dan `codeRevision` (integer minimal 1, wajib, dari `dashboard`).

**200**, bentuknya sama dengan respons `guest-create`.

| Status | `code` | Pemicu |
|---|---|---|
| 404 | `guest_missing` | Undangan tidak ada |
| 409 | `code_conflict` | Kode sudah diganti sejak `codeRevision` itu dimuat. Kode yang berlaku tidak berubah |

- Peringatan sebelum kode diganti ditampilkan layar, sebelum memanggil operasi ini.
- Akibat, sekaligus dalam satu simpanan: `codeRevision` bertambah 1, kode lama dan semua sesi tamu undangan itu tidak berlaku, status menjadi belum terkirim, dan pembatasan salah kode dihapus. Tautan, status aktif, dan RSVP tetap.
- Boleh untuk undangan nonaktif. Kodenya baru bisa dipakai setelah undangan diaktifkan.
- Bila respons hilang atau mendapat `code_conflict`, layar menampilkan peringatan FSD 4.3 dan memuat ulang `dashboard`, lalu admin mengulang dengan `codeRevision` terbaru. Permintaan lama yang diproses belakangan ditolak, sehingga tidak membatalkan kode yang sudah tampil.
- Respons yang datang setelah layar menganggapnya hilang diabaikan.

### 3.9 `POST guest-rsvp`

Rujukan: BR-07, BR-19, BR-20, BR-22, BR-23, BR-24, BR-27.

| Isian | Tipe | Wajib | Batas |
|---|---|---|---|
| `id` | UUID | Ya | |
| `attendance` | string | Ya | `yes` atau `no` |
| `guests` | integer | Ya | `yes`: 1 sampai 3, dan tidak melebihi kuota. `no`: 0 |
| `revision` | integer minimal 1, atau `null` | Ya | `rsvp.revision` saat formulir dibuka. `null` bila saat itu belum ada RSVP |

**200** `{ "saved": true }`.

| Status | `code` | Pemicu |
|---|---|---|
| 404 | `guest_missing` | Undangan tidak ada |
| 409 | `guest_inactive` | Undangan nonaktif |
| 409 | `rsvp_conflict` | RSVP sudah disimpan pihak lain sejak formulir dibuka |
| 409 | `over_quota` | Jumlah orang melebihi kuota saat ini |

Diperiksa sesuai urutan tabel. `rsvp_conflict` juga memuat jawaban terbaru, dengan bentuk yang sama dengan `rsvp` di `dashboard`:

```json
{
  "error": "RSVP ini baru saja berubah. Periksa jawaban terbaru sebelum menyimpan.",
  "code": "rsvp_conflict",
  "rsvp": {
    "attendance": "no", "guests": 0, "message": "Maaf, belum bisa hadir.",
    "filledByAdmin": false, "revision": 4, "updatedAt": "2027-01-10T04:00:00.000Z"
  }
}
```

- Akibat: undangan tetap memiliki satu RSVP, `filledByAdmin` menjadi `true`, `revision` bertambah 1 (mulai dari 1), dan `updatedAt` diperbarui.
- Layar menampilkan jawaban itu berdampingan dengan isian admin. Bila admin tetap menyimpan isiannya, layar mengirim ulang dengan `revision` terbaru.
- Ucapan tidak bisa dikirim. Ucapan yang ada tetap, dan RSVP baru dari admin berucapan kosong (BR-23).
- Batas waktu RSVP tidak diperiksa (BR-27).

### 3.10 `POST group-create`

Rujukan: BR-10. Body: `name` (string, wajib, 1 sampai 50 karakter).

**201:**

```json
{ "group": { "id": "0b8f5c1e-6d0a-4c59-9a1e-2f4b7c3d9e10", "name": "Teman" } }
```

**409** `group_name_taken`: nama sudah dipakai, tanpa membedakan huruf besar dan kecil.

### 3.11 `POST group-update`

Rujukan: BR-10. Body: `id` (UUID, wajib) dan `name` (sama dengan `group-create`).

**200** `{ "saved": true }`. **404** `group_missing`. **409** `group_name_taken`, kecuali nama itu milik kelompok ini sendiri.

### 3.12 `POST deadline`

Rujukan: BR-25, BR-28. Body: `rsvpDeadline` (tanggal yang sah atau `null`, wajib). Tanggal lampau boleh, dan langsung menutup RSVP tamu. RSVP yang sudah masuk tidak berubah.

**200** `{ "saved": true }`.

## 4. Perubahan API tamu

Akses, sesi, dan galat yang ada tidak berubah. Bentuk data lama tetap, sehingga halaman tamu versi lama masih berjalan. Perilakunya berubah hanya setelah batas waktu lewat: RSVP ditolak, dan halaman lama menampilkan teks `error` di formulirnya.

Yang berbeda dari konvensi bagian 1, dan dipertahankan:

- Galat hanya berisi `error`, kecuali `rsvp_closed`.
- Isian `website` yang terisi ditolak, karena itu jebakan untuk bot.
- `guests` diabaikan dan disimpan 0 bila `attendance` bernilai `no`.
- Panjang ucapan dihitung dengan `length` JavaScript, maksimal 1000.

### 4.1 `GET /api/invitation?route=details`

Rujukan: BR-25, BR-26, FSD bagian 5. `guest` mendapat dua isian baru:

```json
{
  "guest": {
    "name": "Budi & Pasangan",
    "quota": 2,
    "rsvp": { "attendance": "yes", "guests": 2, "message": "Selamat ya!" },
    "rsvpDeadline": "2027-01-31",
    "rsvpClosed": false
  },
  "details": {}
}
```

- `details` tidak berubah dan dikosongkan di contoh ini.
- `rsvpDeadline`: `null` berarti tanpa batas.
- `rsvpClosed`: `true` mulai pukul 00.00 WIB pada hari setelah `rsvpDeadline`, menurut jam server. Selalu `false` bila `rsvpDeadline` `null`.
- Yang menentukan formulir terbuka atau tertutup hanya `rsvpClosed`, bukan jam perangkat tamu. Untuk halaman yang tetap terbuka, layar memuat ulang `details` saat halaman kembali dilihat, dan sekali saat jam perangkat melewati batas. Isian yang belum dikirim tidak hilang bila RSVP masih terbuka. Bila keduanya terlewat, galat `rsvp_closed` tetap menutup formulir.
- Kelompok, status terkirim, dan tanda diisi admin tidak dikirim ke tamu.

### 4.2 `POST /api/invitation?route=rsvp`

Rujukan: BR-21, BR-26. Body dan respons berhasil tidak berubah. Galat baru, diperiksa setelah sesi dan sebelum kuota:

| Status | `code` | Pemicu |
|---|---|---|
| 409 | `rsvp_closed` | Permintaan diproses pada atau setelah pukul 00.00 WIB hari berikutnya, walau formulir dibuka sebelumnya |

Akibat simpanan yang berhasil: undangan tetap memiliki satu RSVP, `filledByAdmin` menjadi `false`, `revision` bertambah 1, dan waktu simpan diperbarui, termasuk bila isinya tidak berubah.

Setelah galat `rsvp_closed`, layar memuat ulang `details` dan menampilkan keadaan tertutup.

## 5. Tanggung jawab layar

- **Tautan lengkap:** `<alamat situs>/?invite=<link>`, dengan alamat situs tempat dashboard dibuka (P2).
- **Pesan WhatsApp:** disusun dari teks BR-37 dengan `name`, `link`, dan `accessCode`. Pesan tautan bisa disalin kapan saja dari rincian tamu. Pesan kode hanya saat kode baru dibuat.
- **Pencarian dan filter:** pencarian mencocokkan sebagian nama tanpa membedakan huruf besar dan kecil. Filter status RSVP, kelompok, pengiriman, dan aktif berlaku bersamaan dengan pencarian. Ringkasan tetap memakai `summary` (BR-31, BR-32).
- **Peringatan** sebelum mengganti kode, dan saat `duplicate_name`.
- **Gagal memuat ulang** setelah tindakan berhasil: layar menyatakan tindakan tersimpan tetapi daftar belum terbaru, dengan tombol coba lagi. Kode baru tetap tampil.
- **Tombol simpan** tidak bisa ditekan lagi selama permintaan berjalan, dan isian tidak hilang saat gagal.
- Nama tamu dan ucapan ditampilkan sebagai teks biasa, tidak pernah sebagai HTML.

## 6. Pemetaan aturan

| Aturan | Dipenuhi oleh |
|---|---|
| BR-01 | `login`. Tidak ada operasi tambah admin |
| BR-02 | Konvensi sesi dan urutan galat |
| BR-03, BR-04 | `login`, `logout`, sesi admin |
| BR-05 sampai BR-09, BR-11 | `guest-create`, `guest-update` |
| BR-10 | `group-create`, `group-update` |
| BR-12 sampai BR-14 | `guest-create`, `guest-code` |
| BR-15, BR-37 | Layar (bagian 5) |
| BR-16 | `guest-sent` |
| BR-17, BR-18 | `guest-active`, dan pemeriksaan sesi API tamu yang sudah ada |
| BR-19 sampai BR-24, BR-27 | `guest-rsvp`, `rsvp` tamu |
| BR-25, BR-26, BR-28 | `deadline`, `details`, `rsvp` tamu |
| BR-29 sampai BR-35 | `dashboard`, layar |
| BR-36 | `guest-update`, `guest-active`, `guest-sent`, `group-update`, `deadline` |

## 7. Keputusan pemilik

| No | Keputusan (2026-12-28) |
|---|---|
| P1 | Peringatan nama ganda hanya muncul saat menambah tamu atau mengubah nama |
| P2 | Pesan tautan memakai alamat tempat dashboard dibuka. Pesan untuk tamu disalin dari situs Production |
| P3 | Permintaan kode yang terlambat ditolak lewat `codeRevision`. ERD menjadi 1.1 |

Pertanyaan terbuka: tidak ada.
