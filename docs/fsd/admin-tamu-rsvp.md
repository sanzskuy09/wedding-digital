# FSD: admin tamu dan RSVP

| | |
|---|---|
| Versi | 1.2 |
| Tanggal | 2026-12-29 |
| Status | **Disetujui** |
| Penyetuju | Pemilik, 2026-12-28. BR-38 sampai BR-41: 2026-12-29 |

**Sumber**

- `S1`: `docs/plans/admin-dashboard.md`. Hanya butir **[Pemilik]** yang merupakan permintaan. Butir **[Usulan]** ditulis `S1-U` dan menjadi keputusan lewat persetujuan FSD ini (A15)
- `S2`: jawaban pemilik, 2026-12-28
- `S3`: perilaku yang sudah berjalan, menurut `README.md`, `AGENTS.md`, dan kode
- `S4`: persetujuan pemilik atas FSD, semua asumsi, dan bunyi pesan WhatsApp, 2026-12-28
- `S5`: permintaan impor tamu dan persetujuan pemilik atas rinciannya, 2026-12-29
- `ASUMSI`: usulan penyusun, dikumpulkan di bagian 12 dan disetujui lewat S4

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 2026-12-28 | Draf pertama |
| 0.2 | 2026-12-28 | Perbaikan dari tinjauan pertama: sumber, konflik RSVP, pembatasan masuk, data lama di atas kuota, kriteria terima |
| 0.3 | 2026-12-28 | Perbaikan dari tinjauan kedua: pengecualian data lama, arti waktu RSVP, bentrok dua layar admin |
| 1.0 | 2026-12-28 | Disetujui pemilik. Bunyi pesan WhatsApp ditetapkan (BR-37, AC-28) |
| 1.1 | 2026-12-28 | Pemilik menyetujui pengecualian isian saat sesi admin berakhir. |
| 1.2 | 2026-12-29 | Pemilik meminta impor tamu dari Excel dan CSV (BR-38 sampai BR-41, AC-29 sampai AC-31), lalu menyetujui rinciannya |

## 1. Tujuan

Menambah tamu dan melihat RSVP sekarang dilakukan lewat SQL. Modul ini memberi pemilik satu dashboard untuk memantau kehadiran dan mengelola tamu tanpa SQL. (S1)

## 2. Ruang lingkup

**Termasuk** (butir 1 sampai 5 dan salin pesan serta kode baru: S1-U. Tandai terkirim dan butir 7 sampai 9: S2)

1. Masuk dan keluar untuk satu admin
2. Ringkasan kehadiran
3. Daftar tamu: cari, filter, lihat RSVP dan ucapan
4. Tambah tamu, ubah nama, kuota, dan kelompok
5. Aktifkan dan nonaktifkan undangan
6. Salin pesan tautan dan pesan kode, buat kode baru, tandai terkirim
7. Isi atau ubah RSVP atas nama tamu
8. Tambah kelompok dan ganti nama kelompok
9. Atur batas waktu RSVP
10. Impor tamu dari berkas Excel atau CSV, dan unduh tautan serta kodenya

**Tidak termasuk**

- Kelola konten undangan dan foto (modul 2)
- Mengubah bunyi pesan WhatsApp dari dashboard (modul 2)
- Banyak admin, atau ganti dan reset password dari dashboard
- Menyimpan nomor WhatsApp atau mengirim pesan otomatis (S2: nomor WhatsApp tidak dipilih)
- Ekspor daftar tamu dan RSVP, check-in di lokasi
- Hapus tamu, hapus RSVP, dan hapus kelompok

## 3. Peran dan hak akses

| Tindakan | Admin | Tamu dengan sesi sah | Tanpa sesi |
|---|---|---|---|
| Masuk ke dashboard | Ya | Tidak | Hanya dengan password admin |
| Lihat ringkasan, daftar tamu, semua RSVP | Ya | Tidak | Tidak |
| Tambah dan ubah tamu, kelompok, batas waktu | Ya | Tidak | Tidak |
| Aktifkan, nonaktifkan, buat kode baru, tandai terkirim | Ya | Tidak | Tidak |
| Isi atau ubah RSVP | Semua undangan aktif | Hanya undangannya sendiri, sebelum batas waktu | Tidak |
| Tulis atau ubah ucapan | Tidak | Hanya miliknya, sebelum batas waktu | Tidak |

Sesi tamu tidak pernah memberi akses admin, dan sesi admin tidak membuka undangan sebagai tamu.

## 4. Alur

### 4.1 Masuk dan keluar

1. Admin membuka halaman dashboard dan mengisi password.
2. Bila benar, ringkasan dan daftar tamu tampil. Bila salah, tampil pesan galat tanpa data apa pun.
3. Saat sesi berakhir, tindakan berikutnya mengembalikan admin ke halaman masuk dan tidak menyimpan perubahan.

### 4.2 Tambah dan kirim undangan

1. Admin mengisi nama, kuota, dan kelompok bila perlu.
2. Sistem membuat undangan, lalu menampilkan pesan tautan dan pesan kode, masing-masing dengan tombol salin.
3. Admin mengirim keduanya sebagai dua pesan WhatsApp, lalu menandai undangan terkirim.
4. Gagal: bila koneksi putus sebelum kode tampil, admin memuat ulang daftar. Bila tamunya sudah ada, admin membuat kode baru.

### 4.3 Buat kode baru

1. Admin memilih buat kode baru. Sistem memperingatkan bahwa kode lama dan sesi tamu yang terbuka tidak berlaku lagi.
2. Setelah admin menyetujui, kode baru tampil sekali. Bila batal, kode lama tetap berlaku.
3. Gagal: bila koneksi putus sebelum kode baru tampil, admin diberi tahu bahwa kode lama mungkin sudah tidak berlaku, dan diminta membuat kode baru sekali lagi. Hanya kode yang terakhir dibuat yang berlaku. (ASUMSI A6)

### 4.4 Isi RSVP atas nama tamu

1. Admin membuka tamu, memilih hadir atau tidak hadir, dan mengisi jumlah orang bila hadir.
2. Sistem menyimpan dan memberi tanda "Diisi admin".
3. Gagal: bila RSVP disimpan pihak lain atau dari layar lain sejak formulir dibuka, simpanan ditolak. Jawaban terbaru dan isian admin tampil berdampingan. Admin memilih memakai jawaban terbaru, atau menyimpan isiannya setelah melihat jawaban itu. (ASUMSI A17)

### 4.5 Batas waktu RSVP

1. Admin mengisi atau mengosongkan tanggal batas.
2. Setelah batas lewat, tamu masih bisa membuka undangan dan melihat jawabannya, tetapi tidak bisa mengirim atau mengubahnya.

## 5. Layar

**Masuk**: isian password dan tombol masuk.

**Dashboard**, harus bisa dipakai pada lebar layar 360 px tanpa geser ke samping (`ASUMSI`):

```
Undangan aktif 120   Hadir 64 (131 orang)   Tidak hadir 9   Belum menjawab 47
Belum terkirim 12    Nonaktif 3             Batas RSVP: 31 Jan 2027 [Ubah]

[Cari nama] [Status RSVP] [Kelompok] [Pengiriman] [Aktif]        [+ Tamu]

Budi & Pasangan    Teman    Kuota 2    Hadir (2) · Diisi admin    Terkirim
```

**Rincian tamu**: nama, kuota, kelompok, status aktif, status terkirim, tautan, RSVP, ucapan, waktu RSVP terakhir disimpan, dan siapa yang mengisinya (tamu atau admin). RSVP di atas kuota diberi tanda "Melebihi kuota".

**Undangan tamu**, perubahan pada layar yang sudah ada: bila ada batas waktu, tanggalnya tampil di kartu RSVP. Setelah lewat, formulir diganti jawaban terakhir, atau keterangan bahwa RSVP sudah ditutup bila belum menjawab.

| Keadaan | Yang tampil |
|---|---|
| Belum ada tamu | Keterangan dan tombol tambah tamu |
| Pencarian tanpa hasil | Keterangan dan tombol hapus filter |
| Memuat atau menyimpan | Penanda proses, dan tombol simpan tidak bisa ditekan lagi |
| Gagal memuat | Pesan galat dan tombol coba lagi, bukan angka nol |
| Gagal menyimpan | Pesan galat, dan isian admin tidak hilang |

Pengecualian: bila sesi admin berakhir, isian formulir dibuang dan admin masuk lagi.

## 6. Aturan bisnis

### Akses

| No | Aturan | Sumber |
|---|---|---|
| BR-01 | Hanya ada satu admin, yang masuk dengan password. Tidak ada pendaftaran atau penambahan admin. | S1 [Pemilik]. Password: ASUMSI A16 |
| BR-02 | Setiap permintaan data atau tindakan admin ditolak bila tidak ada sesi admin yang sah. Penolakan tidak memuat data tamu. | S1, S3 |
| BR-03 | Setelah 5 password salah berturut-turut, percobaan masuk ditolak selama 10 menit sejak kesalahan kelima, termasuk dengan password benar. Hitungan digabung dari semua browser, dan kembali ke nol setelah berhasil masuk atau setelah 10 menit itu selesai. Percobaan selama ditolak tidak memperpanjang waktunya. Sesi admin yang sudah terbuka tetap berlaku. | ASUMSI A1, meniru S3 |
| BR-04 | Sesi admin berakhir 24 jam setelah masuk, saat admin keluar di browser itu, atau saat password diganti. | ASUMSI A2 |

### Tamu dan kelompok

| No | Aturan | Sumber |
|---|---|---|
| BR-05 | Kuota setiap undangan 1 sampai 3 orang, termasuk penerima. | S3 |
| BR-06 | Kuota tidak bisa diturunkan di bawah jumlah orang pada RSVP hadir, termasuk pada undangan nonaktif. Perubahan ditolak seluruhnya dan alasannya ditampilkan. | S2 |
| BR-07 | Penyimpanan RSVP atau perubahan kuota tidak boleh menghasilkan jumlah orang hadir di atas kuota, termasuk saat admin mengubah kuota bersamaan dengan tamu mengirim RSVP. Yang tersimpan lebih dulu berlaku, yang lain ditolak. | S2, S3 |
| BR-08 | Nama yang sama persis dengan undangan lain, tanpa membedakan huruf besar dan kecil, memunculkan peringatan. Admin boleh tetap menyimpan. | ASUMSI A3 |
| BR-09 | Mengubah nama tidak mengubah tautan, kode, atau RSVP. Tamu melihat nama baru saat undangan dimuat lagi. | ASUMSI A4 |
| BR-10 | Admin bisa menambah dan mengganti nama kelompok. Nama kelompok unik tanpa membedakan huruf besar dan kecil. | S2. Keunikan: ASUMSI A5 |
| BR-11 | Satu undangan masuk paling banyak satu kelompok, dan boleh tanpa kelompok. | S2 |

### Undangan dan kode

| No | Aturan | Sumber |
|---|---|---|
| BR-12 | Kode akses tampil hanya sekali saat dibuat. Setelah layar ditutup, kode tidak bisa dilihat lagi. | S3 |
| BR-13 | Membuat kode baru langsung membatalkan kode lama dan semua sesi tamu undangan itu. Tautan dan RSVP tetap. | S1-U, ASUMSI A6 |
| BR-14 | Membuat kode baru mengembalikan status pengiriman menjadi belum terkirim, dan menghapus pembatasan akibat salah kode. | ASUMSI A6 |
| BR-15 | Pesan tautan dan pesan kode disalin terpisah. Pesan tautan tidak memuat kode, dan pesan kode tidak memuat tautan. | S3 |
| BR-16 | Status terkirim ditandai dan dibatalkan manual oleh admin. Menyalin pesan tidak mengubahnya. | S2. Cara menandai: ASUMSI A7 |
| BR-17 | Undangan nonaktif tidak bisa dibuka tamu, termasuk lewat sesi yang masih terbuka. Tamu melihat penolakan yang sama seperti kode salah. | S3 |
| BR-18 | Mengaktifkan kembali memulihkan tautan, kode, dan RSVP yang sama. | S2. Kode: S3 |

### RSVP

| No | Aturan | Sumber |
|---|---|---|
| BR-19 | Satu undangan memiliki paling banyak satu RSVP. Hadir berisi 1 orang sampai sebanyak kuota, tidak hadir berisi 0 orang. Data lama dikecualikan menurut BR-35. | S3 |
| BR-20 | Admin boleh mengisi dan mengubah kehadiran serta jumlah orang. RSVP yang terakhir disimpan admin bertanda "Diisi admin". | S2 |
| BR-21 | Tamu tetap bisa memperbarui RSVP yang diisi admin selama batas waktu belum lewat. Setiap pengiriman dari tamu, termasuk yang hanya mengubah ucapan atau tidak mengubah apa pun, dianggap konfirmasi tamu: tanda "Diisi admin" hilang dan waktu RSVP terakhir disimpan diperbarui. | S2. Arti pengiriman: ASUMSI A19 |
| BR-22 | Simpanan RSVP dari admin ditolak bila RSVP itu dikirim tamu, atau disimpan admin dari layar lain, sejak formulir dibuka. Jawaban terbaru ditampilkan, isian admin tidak hilang, dan tidak ada yang tertimpa tanpa pilihan admin. Bila RSVP disimpan lagi sebelum admin memilih, simpanan ditolak lagi. | S2. Tampilan dan layar admin lain: ASUMSI A17 |
| BR-23 | Admin tidak bisa menulis atau mengubah ucapan tamu. Ucapan yang ada tetap tersimpan saat admin mengubah kehadiran. | ASUMSI A8 |
| BR-24 | Admin tidak bisa mengisi RSVP undangan nonaktif, dan tidak bisa mengembalikan RSVP menjadi belum menjawab. | ASUMSI A9 |
| BR-25 | Batas waktu RSVP satu untuk semua tamu dan boleh kosong. Kosong berarti tanpa batas. | S2. Berlaku untuk semua: ASUMSI A10 |
| BR-26 | Tamu bisa mengirim RSVP sebelum pukul 00.00 WIB pada hari setelah tanggal batas. Mulai pukul 00.00 permintaan ditolak, walau formulirnya dibuka sebelum batas. | S2. Jam dan zona: ASUMSI A10 |
| BR-27 | Batas waktu tidak berlaku bagi admin. | ASUMSI A11 |
| BR-28 | Admin boleh memajukan, memundurkan, atau mengosongkan batas waktu kapan saja, dan langsung berlaku. RSVP yang sudah masuk tidak berubah. | S2. Rincian: ASUMSI A11 |

### Ringkasan dan daftar

| No | Aturan | Sumber |
|---|---|---|
| BR-29 | Ringkasan hadir, tidak hadir, belum menjawab, dan belum terkirim hanya menghitung undangan aktif. Jumlah undangan nonaktif tampil terpisah. | S2 |
| BR-30 | Undangan aktif = hadir + tidak hadir + belum menjawab. Jumlah orang adalah total orang pada RSVP hadir. | Turunan BR-19 dan BR-29 |
| BR-31 | Ringkasan tidak berubah karena pencarian atau filter. | ASUMSI A12 |
| BR-32 | Pencarian mencocokkan sebagian nama tanpa membedakan huruf besar dan kecil. Semua filter dan pencarian berlaku bersamaan. Daftar urut nama A sampai Z. | S1-U. Rincian: ASUMSI A12 |
| BR-33 | Data diperbarui saat halaman dimuat, setelah admin menyimpan, dan saat admin menekan muat ulang. Tidak ada pembaruan langsung. | ASUMSI A12 |
| BR-34 | RSVP lama yang tidak terhubung ke undangan tidak tampil dan tidak dihitung. Datanya tetap tersimpan. | ASUMSI A13 |
| BR-35 | RSVP yang sudah melebihi kuota sebelum modul ini dipakai tidak diubah otomatis. Undangannya bertanda "Melebihi kuota" dan orangnya dihitung sesuai RSVP, sampai kuota dinaikkan atau RSVP diperbarui sesuai kuota. Selama itu, nama, kelompok, status aktif, status terkirim, dan kode tetap bisa diubah. | ASUMSI A18 |
| BR-36 | Bila admin menyimpan data yang sama dari dua layar, simpanan terakhir berlaku. RSVP mengikuti BR-22, dan kuota tetap mengikuti BR-06. | ASUMSI A20 |
| BR-37 | Bunyi kedua pesan mengikuti teks di bawah tabel ini. `{nama}`, `{tautan}`, dan `{kode}` diganti data undangan. | S4 |
| BR-38 | Admin bisa menambah tamu dari berkas `.xlsx` (sheet pertama) atau `.csv` dengan kolom Nama, Kuota, dan Kelompok, maksimal 500 tamu per berkas. Kuota kosong berarti 1. Kelompok yang belum ada dibuat. | S5 |
| BR-39 | Bila ada baris yang tidak valid, nomor barisnya ditampilkan dan tidak ada tamu yang disimpan. | S5 |
| BR-40 | Nama yang sudah ada dilewati dan ditandai. Admin boleh tetap menambahkannya, sesuai BR-08. | S5 |
| BR-41 | Setelah impor, admin bisa mengunduh pesan tautan dan pesan kode dalam kolom terpisah. Panel tidak tertutup sebelum kode diunduh kecuali admin memilihnya, karena BR-12 tetap berlaku. | S5 |

Pesan tautan:

> Assalamu'alaikum, {nama}. Dengan bahagia kami mengundang Anda ke pernikahan Ihsan & Syifa. Buka undangannya di: {tautan}. Kode aksesnya kami kirim di pesan berikutnya.

Pesan kode:

> Kode akses undangan: {kode}

## 7. Validasi

| Isian | Wajib | Batas | Sumber |
|---|---|---|---|
| Password | Ya | Tidak kosong | ASUMSI A16 |
| Nama tamu | Ya | 1 sampai 100 karakter setelah spasi tepi dibuang | S3 |
| Kuota | Ya | Bilangan bulat 1 sampai 3 | S3 |
| Kelompok | Tidak | Harus kelompok yang ada | S2 |
| Nama kelompok | Ya | 1 sampai 50 karakter setelah spasi tepi dibuang | ASUMSI A5 |
| Kehadiran | Ya | Hadir atau tidak hadir | S3 |
| Jumlah orang | Bila hadir | Bilangan bulat, 1 sampai kuota | S3 |
| Batas waktu | Tidak | Tanggal yang sah, boleh tanggal lampau untuk langsung menutup RSVP | ASUMSI A11 |

## 8. Status

| Status | Dari | Ke | Pemicu |
|---|---|---|---|
| Undangan | Aktif (awal) | Nonaktif | Admin |
| | Nonaktif | Aktif | Admin |
| Pengiriman | Belum terkirim (awal) | Terkirim | Admin menandai |
| | Terkirim | Belum terkirim | Admin membatalkan, atau membuat kode baru |
| RSVP | Belum menjawab (awal) | Hadir atau tidak hadir | Tamu atau admin |
| | Hadir | Tidak hadir, dan sebaliknya | Tamu atau admin |

Undangan yang sudah ada sebelum modul ini dimulai sebagai belum terkirim dan tanpa kelompok. (ASUMSI A7)

## 9. Data pribadi

- Data semua tamu hanya tampil bagi admin yang sudah masuk. Tamu dengan sesi sah hanya melihat nama, kuota, dan RSVP undangannya sendiri. (S1, S3)
- Kode akses tidak pernah disimpan dalam bentuk asli (S3), begitu juga password admin (ASUMSI A16).
- Tidak ada penghapusan otomatis. Penghapusan setelah acara dilakukan manual di luar dashboard. (S2)
- Tidak ada riwayat lengkap perubahan. Yang dicatat hanya waktu RSVP terakhir disimpan dan pengisinya. (ASUMSI A14)

## 10. Layanan luar

Tidak ada. Admin menyalin pesan dan mengirimnya sendiri lewat WhatsApp. (S3)

## 11. Kriteria terima

| No | Kriteria | Aturan |
|---|---|---|
| AC-01 | Tanpa sesi admin, atau hanya dengan sesi tamu, semua data dan tindakan admin ditolak tanpa memuat data tamu. | BR-02 |
| AC-02 | Setelah 5 password salah dari dua browser berbeda, password benar ditolak. Setelah 10 menit, password benar diterima. Empat salah, satu benar, lalu satu salah tidak memicu penolakan. | BR-03 |
| AC-03 | Setelah keluar, sesi yang sama tidak bisa dipakai lagi. Sesi berumur lebih dari 24 jam dan sesi sebelum password diganti ditolak. | BR-04 |
| AC-04 | Kuota 1 dan 3 diterima. Kuota 0, 4, dan 1,5 ditolak. | BR-05 |
| AC-05 | RSVP hadir 3 orang: kuota diturunkan ke 2 ditolak, dan nama yang diubah bersamaan juga tidak tersimpan. | BR-06 |
| AC-06 | Kuota 3 diturunkan ke 2 bersamaan dengan RSVP 3 orang: tepat satu yang berhasil. | BR-07 |
| AC-07 | Menambah "budi" saat "Budi" sudah ada memunculkan peringatan, dan bisa dilanjutkan. | BR-08 |
| AC-08 | Setelah nama diubah, tautan dan kode lama tetap membuka undangan dengan nama baru. | BR-09 |
| AC-09 | Kelompok "teman" ditolak saat "Teman" sudah ada. Mengganti nama kelompok terlihat pada semua tamunya. Memilih kelompok lain menggantikan yang lama, dan tamu bisa disimpan tanpa kelompok. | BR-10, BR-11 |
| AC-10 | Setelah layar kode ditutup, tidak ada layar atau respons yang memuat kode itu. | BR-12 |
| AC-11 | Undangan sedang dibatasi karena salah kode, lalu kode baru dibuat: kode baru langsung diterima, kode lama dan sesi tamu lama ditolak, RSVP tetap, dan status menjadi belum terkirim. Kode dibuat dua kali: hanya yang terakhir diterima. | BR-13, BR-14 |
| AC-12 | Pesan tautan tidak memuat kode, pesan kode tidak memuat tautan, dan menyalin keduanya tidak mengubah status pengiriman. | BR-15, BR-16 |
| AC-13 | Undangan dinonaktifkan: tamu yang sedang membuka ditolak pada permintaan berikutnya, dan orangnya keluar dari ringkasan. Diaktifkan lagi: kode lama berlaku, RSVP sama, dan orangnya dihitung kembali. | BR-17, BR-18, BR-29 |
| AC-14 | Admin mengisi hadir 2: tanda muncul dan ucapan tidak berubah. Tamu lalu mengubah ucapan saja: tanda hilang. | BR-20, BR-21, BR-23 |
| AC-15 | Tamu mengirim RSVP setelah admin membuka formulir: simpanan admin ditolak, jawaban tamu tetap tersimpan, dan layar menampilkan jawaban terbaru beserta isian admin. Admin memilih menyimpan isiannya: tersimpan dengan tanda "Diisi admin". Hal yang sama berlaku bila RSVP disimpan admin dari layar lain. | BR-22 |
| AC-16 | Admin tidak bisa mengisi RSVP undangan nonaktif, dan tidak bisa mengembalikan RSVP menjadi belum menjawab. | BR-24 |
| AC-17 | Batas 31 Januari: RSVP pukul 23.59.59,999 WIB diterima, dan 1 Februari pukul 00.00.00,000 WIB ditolak. Admin masih bisa mengisi. | BR-26, BR-27 |
| AC-18 | Batas dikosongkan: tamu bisa mengirim lagi, dan RSVP lama tidak berubah. | BR-25, BR-28 |
| AC-19 | Dengan 2 hadir (5 orang), 1 tidak hadir, 1 belum menjawab, dan 1 nonaktif yang RSVP hadir, semuanya belum terkirim: tampil aktif 4, hadir 2 (5 orang), tidak hadir 1, belum menjawab 1, belum terkirim 4, nonaktif 1. Angka tetap sama saat filter dipakai. | BR-29, BR-30, BR-31 |
| AC-20 | Pencarian "bud" dengan filter hadir hanya menampilkan nama yang memuat "bud" dan berstatus hadir. | BR-32 |
| AC-21 | Saat data gagal dimuat, tampil pesan galat, bukan angka nol. | Bagian 5 |
| AC-22 | Tidak ada layar atau tindakan untuk mendaftar atau menambah admin. | BR-01 |
| AC-23 | RSVP tidak hadir tersimpan dengan 0 orang. Mengirim RSVP dua kali tetap menghasilkan satu RSVP, berisi jawaban terakhir. | BR-19 |
| AC-24 | RSVP baru dari tamu tidak mengubah dashboard yang sedang terbuka, dan tampil setelah admin menekan muat ulang. Setelah admin menyimpan, daftar dan ringkasan memuat perubahan itu tanpa muat ulang manual. | BR-33 |
| AC-25 | RSVP lama tanpa undangan tidak muncul di daftar dan tidak mengubah angka ringkasan. | BR-34 |
| AC-26 | Undangan lama berkuota 2 dengan RSVP 3 orang: bertanda "Melebihi kuota" dan dihitung 3 orang. Namanya bisa diubah tanpa mengubah kuota atau RSVP. Setelah kuota menjadi 3, tanda hilang. | BR-35 |
| AC-27 | Nama tamu disimpan dari dua layar admin: nama dari simpanan terakhir yang berlaku. | BR-36 |
| AC-28 | Pesan yang disalin sama persis dengan teks BR-37, dengan nama, tautan, dan kode undangan itu. | BR-37 |
| AC-29 | Berkas berisi 3 tamu dan satu kelompok baru: 3 undangan dan kelompok itu tersimpan, dan setiap tamu punya kode sendiri di berkas unduhan. | BR-38, BR-41 |
| AC-30 | Berkas dengan kuota 5 pada baris 3: baris 3 disebutkan, dan tidak ada tamu yang tersimpan. | BR-39 |
| AC-31 | Berkas yang sama diimpor dua kali: impor kedua tidak menambah tamu sampai admin memilih tetap menambahkan. | BR-40 |

## 12. Asumsi dan pertanyaan terbuka

Semua asumsi disetujui pemilik pada 2026-12-28 (S4).

| No | Asumsi | Alasan |
|---|---|---|
| A1 | Pembatasan masuk: 5 kali salah dari semua browser, tunggu 10 menit | Sama dengan kode tamu. Akibatnya, orang lain yang sengaja salah password bisa menunda admin masuk |
| A2 | Sesi admin 24 jam | Lebih pendek dari sesi tamu (7 hari) karena membuka semua data |
| A3 | Nama ganda diperingatkan, tidak dilarang | Dua tamu bisa bernama sama, tetapi salah input menggandakan hitungan |
| A4 | Nama boleh diubah setelah undangan dikirim | Memperbaiki salah ketik tanpa mengirim ulang |
| A5 | Nama kelompok unik, maksimal 50 karakter | Mencegah kelompok kembar |
| A6 | Kode bisa diganti pada undangan yang sama. Status menjadi belum terkirim, dan pembatasan salah kode dihapus | Sekarang kode hilang berarti menonaktifkan undangan dan membuat yang baru, sehingga RSVP terpisah |
| A7 | Terkirim ditandai manual. Undangan lama dimulai belum terkirim | Sistem tidak tahu pesan WhatsApp benar dikirim |
| A8 | Admin tidak menyentuh ucapan | Ucapan adalah kata-kata tamu |
| A9 | Tidak ada RSVP admin untuk undangan nonaktif, dan tidak ada tombol kosongkan RSVP | Belum diminta |
| A10 | Satu batas waktu, sampai akhir hari WIB | Acara berlangsung di zona WIB |
| A11 | Admin bebas dari batas waktu dan bebas mengubahnya | Menampung kabar terlambat |
| A12 | Perilaku ringkasan, urutan, pencarian, dan muat ulang | Bentuk paling sederhana |
| A13 | RSVP lama tanpa undangan diabaikan | Tidak punya kuota atau status aktif |
| A14 | Tanpa riwayat perubahan lengkap | Hanya satu admin |
| A15 | Semua fitur `S1-U` di bagian 2 memang dibutuhkan | Berasal dari usulan rencana, bukan permintaan langsung |
| A16 | Admin masuk dengan password saja, dan password tidak disimpan dalam bentuk asli | Paling sederhana untuk satu orang, tanpa layanan luar |
| A17 | Saat bentrok, termasuk antara dua layar admin, jawaban terbaru dan isian admin tampil berdampingan | Admin bisa memutuskan tanpa mengetik ulang |
| A18 | RSVP lama di atas kuota diberi tanda, tidak diubah | Kuota pernah bisa diubah langsung di database |
| A19 | Setiap pengiriman tamu menghapus tanda "Diisi admin" | Formulir tamu mengirim kehadiran, jumlah, dan ucapan sekaligus |
| A20 | Dua layar admin: simpanan terakhir berlaku, kecuali RSVP | Hanya satu admin |

**Pertanyaan terbuka**: tidak ada.
