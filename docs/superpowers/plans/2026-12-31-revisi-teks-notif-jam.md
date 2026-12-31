# Revisi Teks, Notifikasi "Tring", Ilustrasi, dan Jam Resepsi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menerapkan revisi dari pemilik: empat teks, jam resepsi, tukar ilustrasi, dan notifikasi yang "baru masuk" dengan bunyi saat pindah ke halaman kedua.

**Architecture:** Semua perubahan tampilan ada di `src/views/HomeView.vue` dan `src/style.scss`. Bunyi dibuat dengan Web Audio API (tanpa berkas audio, tanpa dependency). Tukar ilustrasi dilakukan di peta `photoFiles` pada server.

**Tech Stack:** Vue 3 `<script setup>`, SCSS, Web Audio API, `node:test`.

**Spec:** Permintaan revisi pemilik, disalin di Global Constraints (tidak ada dokumen terpisah).

## Global Constraints

- Jalankan semua perintah dari folder `invitation/`. Ikuti `AGENTS.md`.
- **Jangan commit, push, atau deploy.** Git dijalankan pemilik.
- Jangan membaca `.env.local` atau `../secrets/`. Jangan mengubah data database `wedding`.
- Jangan menambah dependency.
- Gaya kode: ES module, tanpa titik koma, kutip tunggal, indentasi dua spasi.
- Teks disalin persis seperti di plan ini, termasuk emoji.

## Review Focus

1. HP dalam mode senyap atau browser tanpa Web Audio: notifikasi tetap muncul, tidak ada galat (tes di Task 3).
2. Tamu kembali dari chat ke layar kunci: notifikasi tidak "masuk" lagi (Task 3, `arriving`).
3. `prefers-reduced-motion`: notifikasi langsung tampil tanpa animasi (Task 3).
4. `INVITATION_DETAILS_JSON` terisi: jam di kode contoh tertimpa, jadi jam lama masih bisa tampil (catatan pemilik di bawah).
5. Layar 360px: kalimat pembuka yang lebih panjang tidak mendorong tombol "Lihat pesan undangan" keluar layar (cek manual).

---

### Task 1: Empat revisi teks

**Files:**
- Modify: `src/views/HomeView.vue` (template)

- [x] **Step 1: Ganti kalimat pembuka** (`<p>` di dalam `.editorial-copy`)

```html
<p>Ada satu pesan paling tulus<br>yang ingin kami bagikan istimewa untukmu</p>
```

- [x] **Step 2: Ganti baris terakhir bubble chat kedua** (baris "Dan kamu adalah bagian dari cerita ini. 🤍")

```html
Dan kami ingin mengajakmu menjadi bagian dari cerita ini. 🤍
```

- [x] **Step 3: Ganti kalimat sebelum dresscode** (bubble `time="09.43"` yang berawal "Supaya hari itu")

```html
<p>Agar hari itu terasa makin harmonis,<br>berikut nuansa warna yang kami rekomendasikan sebagai pilihan busana. 🤍</p>
```

- [x] **Step 4: Ganti kalimat sebelum galeri** (bubble `time="09.44"`; `_frame_` berarti huruf miring)

```html
<p>Sebelum tiba di hari itu,<br>kami ingin membagikan beberapa <em>frame</em> kecil dari perjalanan kami. 📸</p>
```

- [x] **Step 5: Verifikasi**

Run: `grep -cE "pesan paling tulus|mengajakmu menjadi bagian|makin harmonis|<em>frame</em> kecil" src/views/HomeView.vue`
Expected: `4`

---

### Task 2: Jam resepsi 12.00–15.00

**Files:**
- Modify: `server/invitation-details.js:9`
- Modify: `src/views/HomeView.vue` (fungsi `saveCalendar`)

- [x] **Step 1:** Ubah `time` acara `Resepsi` menjadi `'12.00 – 15.00 WIB'` (pakai tanda `–` yang sama dengan akad).

- [x] **Step 2:** Di `saveCalendar`, ubah durasi `6 * 3600000` menjadi `7 * 3600000`, supaya acara di kalender berakhir pukul 15.00 (mulai akad 08.00).

- [x] **Step 3: Verifikasi**

Run: `grep -n "12.00 – 15.00 WIB" server/invitation-details.js; grep -c "7 \* 3600000" src/views/HomeView.vue`
Expected: satu baris berisi `Resepsi`, lalu `1`

---

### Task 3: Notifikasi "baru masuk" + bunyi tring

**Files:**
- Create: `src/lib/ting.js`
- Create: `tests/ting.test.mjs`
- Modify: `src/views/HomeView.vue` (`continueIntro`, `open`, tombol `.notification`)
- Modify: `src/style.scss` (tambah di akhir berkas)

**Interfaces:**
- Produces: `playTing(delay = 0, AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext): void`

"Halaman kedua" adalah layar kunci yang muncul di HP setelah tombol "Lihat pesan undangan". Bunyi harus dijadwalkan langsung di dalam klik itu (tanpa `setTimeout`), kalau tidak browser memblokirnya. Di desktop tombol ini tersembunyi, jadi tidak ada animasi atau bunyi.

- [x] **Step 1: Tulis tes yang gagal** di `tests/ting.test.mjs`

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { playTing } from '../src/lib/ting.js'

test('tanpa Web Audio tidak melempar galat', () => {
  assert.doesNotThrow(() => playTing(0, undefined))
})

test('dua nada dijadwalkan setelah jeda', () => {
  const starts = []
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }
  class Fake {
    currentTime = 10
    destination = {}
    resume() { return Promise.resolve() }
    close() { return Promise.resolve() }
    createOscillator() { return { frequency: {}, connect: node => node, start: at => starts.push(at), stop() {} } }
    createGain() { return { gain: param, connect: node => node } }
  }
  playTing(0.6, Fake)
  assert.equal(starts.length, 2)
  assert.ok(starts[0] >= 10.6 && starts[1] > starts[0])
})
```

- [x] **Step 2:** Run `node --test tests/ting.test.mjs`. Expected: FAIL, modul `ting.js` belum ada. _(Tahap gagal ini tidak bisa diverifikasi ulang; tesnya kini lolos.)_

- [x] **Step 3:** Implementasi `playTing` di `src/lib/ting.js`: dua osilator `sine` 1568 Hz lalu 2093 Hz (selisih 0,09 detik), volume puncak sekitar 0,2 dan meluruh eksponensial selama sekitar 0,5 detik, `resume()` dipanggil dulu, context ditutup pada `onended` nada kedua. Seluruh isi dibungkus `try/catch` karena bunyi hanya hiasan.

- [x] **Step 4:** Run `node --test tests/ting.test.mjs`. Expected: 2 lolos.

- [x] **Step 5: Pasang di `HomeView.vue`**
  - `import { playTing } from '../lib/ting.js'`
  - `const arriving = ref(false)`
  - `continueIntro`: sebelum `await` pertama, set `arriving.value = true` dan panggil `playTing(0.6)`.
  - `open`: set `arriving.value = false`.
  - Tombol notifikasi: `<button class="notification" :class="{ arriving }" …>`

- [x] **Step 6: Animasi** di akhir `src/style.scss`. Jeda `.6s` sama dengan jeda bunyi. `backwards` (bukan `both`) supaya `transform` saat hover tetap jalan.

```scss
@media(prefers-reduced-motion:no-preference){.notification.arriving{animation:notification-in .5s cubic-bezier(.2,.9,.3,1.3) .6s backwards}}
@keyframes notification-in{from{opacity:0;transform:translateY(28px) scale(.94)}}
```

---

### Task 4: Tukar ilustrasi bubble ketiga

**Files:**
- Modify: `server/invitations.js:12-20` (`photoFiles`)
- Modify: `src/style.scss` (aturan `.profile-cover img` dan `.gallery-grid button:nth-child(3) img` yang **terakhir**)

Bubble ketiga sekarang memakai `illustration-2.jpg` (selfie kamera, melet). Gantinya close-up kedua di galeri, `illustration-5.png` (kedip, sangat dekat). Ilustrasi lama pindah ke tempat `illustration-5` di galeri.

- [x] **Step 1:** Di `photoFiles`, tukar berkasnya: `moment` → `./private-images/illustration-5.png`, `gallery5` → `./private-images/illustration-2.jpg`. ID tidak berubah; `Content-Type` sudah mengikuti ekstensi.

- [x] **Step 2:** `illustration-5` berbentuk tegak, sedangkan sampul hanya setinggi 240px dan bagian bawahnya tertutup judul. Ubah `.profile-cover img{object-position:center 44%;…}` menjadi `center 58%` supaya mata berada di atas judul.

- [x] **Step 3:** `illustration-2` berbentuk melebar, sedangkan kotaknya tegak, jadi `cover` akan memotong wajah. Ganti aturan `.gallery-grid button:nth-child(3) img{object-position:center 70%}` menjadi:

```scss
.gallery-grid button:nth-child(3) img{object-fit:contain;object-position:center bottom}
```

Latar kotak (`#f7edda`) senada dengan latar gambar, sehingga gambar utuh duduk di bawah.

---

### Task 5: Pemeriksaan akhir

- [x] **Step 1:** Run `node --test tests/invitations.test.mjs tests/rsvp.test.mjs tests/admin.test.mjs tests/rsvp-card.test.mjs tests/admin-screen.test.mjs tests/guest-import.test.mjs tests/ting.test.mjs`
Expected: semua lolos.

- [x] **Step 2:** Run `npm run build && node scripts/verify-build.mjs`
Expected: kode keluar 0.

- [x] **Step 3:** Laporkan ke pemilik daftar cek manual di bawah. Jangan menandainya lolos bila belum dilihat.

## Cek manual oleh pemilik (di HP, `npm run dev` atau Preview)

- Notifikasi meluncur masuk dengan bunyi "tring" setelah "Lihat pesan undangan". Di iPhone, matikan mode senyap.
- Kembali dari chat: notifikasi diam di tempat.
- Sampul bubble ketiga: wajah tidak tertutup judul. Bila tertutup, naikkan atau turunkan angka `58%`.
- Galeri: ilustrasi kamera tampil utuh di kanan atas.
- Jam resepsi 12.00 – 15.00 WIB.
- Layar kecil: halaman depan tidak terpotong.

## Catatan pemilik: jam di produksi

Jika `INVITATION_DETAILS_JSON` diisi (di `.env.local` atau Vercel), isinya menimpa `server/invitation-details.js`. Ubah juga jam `Resepsi` di sana menjadi `12.00 – 15.00 WIB`, dan di template detail acara yang Anda simpan di luar repo.
