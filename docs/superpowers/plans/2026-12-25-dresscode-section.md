# Dresscode Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan section rekomendasi dresscode (3 warna) untuk tamu di undangan.

**Architecture:** Satu kartu chat statis di `HomeView.vue`, tepat setelah kartu acara dan sebelum pengantar galeri, dibungkus `ChatBubble` seperti section lain. Warna digambar dengan CSS; tanpa gambar, komponen baru, dependency, atau perubahan API/database.

**Tech Stack:** Vue 3 (`<script setup>`), SCSS global di `src/style.scss`, Vite.

**Spec:** Permintaan pemilik undangan ("tambahkan section dresscode yang direkomendasikan dipakai para tamu") beserta moodboard 3 swatch: cokelat tua satin, hijau olive, burgundy. Tidak ada dokumen spec terpisah; `../prd.md` belum memuat dresscode.

## Global Constraints

- Semua perintah dijalankan dari folder `invitation/`.
- Teks UI berbahasa Indonesia, gaya sapaan "kamu".
- Warna (diambil dari moodboard): Cokelat Tua `#321e17`, Hijau Olive `#4a4e1c`, Burgundy `#511f2a`.
- Dresscode bersifat rekomendasi, bukan kewajiban.
- Nilai ditulis statis di template, **jangan** dipindah ke `server/invitation-details.js`: di produksi `INVITATION_DETAILS_JSON` menggantikan seluruh objek detail, sehingga field baru akan hilang.
- Moodboard asli tidak dimasukkan ke repo (berisi foto pihak ketiga, repo publik).
- Working tree sudah berisi banyak perubahan belum di-commit (termasuk `HomeView.vue` dan `style.scss`) di branch `feature/private-invitations`. Jangan `git checkout`/`stash`/`reset`, dan jangan commit kecuali pemilik memintanya.

## Review Focus

- Layar 360px: tiga swatch tetap satu baris, label "Cokelat Tua"/"Hijau Olive" boleh turun baris tapi tidak terpotong atau membuat scroll horizontal.
- Screen reader / buta warna: setiap warna punya nama berupa teks, bukan hanya lingkaran warna.
- Desktop ≤1100px (kolom 440px): kartu tidak meluber dari bubble.
- `prefers-reduced-motion`: kartu langsung tampil (sudah ditangani `ChatBubble`; cukup jangan membuat animasi sendiri).

---

### Task 1: Kartu dresscode

**Files:**
- Modify: `src/views/HomeView.vue` (template: sisipkan setelah baris `<div id="event" class="section-anchor">…</div>`)
- Modify: `src/style.scss` (tambahkan di akhir file)

Tidak ada unit test baru: ini markup statis dan project tidak punya alat test komponen. Verifikasinya build, test yang sudah ada, dan cek visual.

**Interfaces:**
- Consumes: `ChatBubble` (props `time`, `noTime`), class `card-eyebrow`, variabel CSS `--serif`, `--burgundy`, `--muted-ink`, `--paper-line`.
- Produces: elemen `#dresscode`, class `.dresscode-card`.

- [ ] **Step 1: Sisipkan markup di `HomeView.vue`**

```vue
            <ChatBubble time="09.43"><p>Supaya hari itu makin serasi,<br>ini warna busana yang kami rekomendasikan. 🤎</p></ChatBubble>
            <div id="dresscode" class="section-anchor"><ChatBubble no-time>
              <div class="dresscode-card">
                <div class="card-eyebrow">DRESSCODE</div>
                <h2>Nuansa hari bahagia</h2>
                <ul>
                  <li><span style="background: #321e17" aria-hidden="true"></span>Cokelat Tua</li>
                  <li><span style="background: #4a4e1c" aria-hidden="true"></span>Hijau Olive</li>
                  <li><span style="background: #511f2a" aria-hidden="true"></span>Burgundy</li>
                </ul>
                <p>Sekadar rekomendasi, kehadiranmu tetap yang utama.</p>
              </div>
            </ChatBubble></div>
```

- [ ] **Step 2: Tambahkan style di akhir `src/style.scss`**

```scss
.dresscode-card{padding:10px 3px 2px;text-align:center}
.dresscode-card h2{font-family:var(--serif);font-size:25px;font-weight:400;color:var(--burgundy);margin-top:11px;letter-spacing:-.4px}
.dresscode-card ul{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;list-style:none;margin:22px 0 18px;padding:0;font-size:10px}
.dresscode-card li{display:flex;flex-direction:column;align-items:center;gap:9px}
.dresscode-card li>span{width:100%;max-width:72px;aspect-ratio:1;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px var(--paper-line),inset 0 0 18px #0004}
.bubble-content .dresscode-card>p{font-size:10px;color:var(--muted-ink);border-top:1px solid var(--paper-line);padding-top:12px}
```

- [ ] **Step 3: Jalankan test dan build**

Run: `node --test tests/*.test.mjs && npm run build`
Expected: `pass 17`, `fail 0` (baseline 25 Des 2026), lalu build selesai dengan `Worker built with … assets`.

- [ ] **Step 4: Cek visual dengan API tiruan**

Halaman undangan terkunci kode akses, jadi buat `.local/preview.mjs` (folder ini di-gitignore):

```js
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createInvitationApi, sendInvitationResponse } from '../server/invitations.js'

const handle = createInvitationApi({ rpc: async () => ({ name: 'Tamu Uji', quota: 2, rsvp: null }) })
const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 5199 },
  plugins: [vue(), { name: 'preview-api', configureServer(s) {
    s.middlewares.use('/api/invitation', async (req, res) => {
      const query = Object.fromEntries(new URL(req.url, 'http://x').searchParams)
      const headers = { ...req.headers, cookie: `wedding_session=${'b'.repeat(64)}` }
      await sendInvitationResponse(await handle({ method: req.method, headers, query }), res)
    })
  } }]
})
await server.listen()
server.printUrls()
```

Run: `node .local/preview.mjs` (background), buka `http://127.0.0.1:5199/?invite=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`, klik "Buka pesan", scroll ke bawah kartu acara.

Expected: bubble pengantar lalu kartu dengan 3 lingkaran berlabel; cek di lebar 360px, 390px, dan desktop 1024px sesuai Review Focus. Setelah selesai, matikan proses itu dan hapus `.local/preview.mjs`.
