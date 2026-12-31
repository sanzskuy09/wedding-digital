<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { ArrowUpRight, ArrowDown, ArrowRight, Heart, MessageCircle, LockKeyhole, CalendarDays, MapPin, Send, CheckCheck, Image, Wifi, Signal, BatteryFull, ChevronLeft, ChevronRight, X, ShieldCheck } from 'lucide-vue-next'
import ChatHeader from '../components/ChatHeader.vue'
import ChatBubble from '../components/ChatBubble.vue'
import RsvpCard from '../components/RsvpCard.vue'
import { playTing } from '../lib/ting.js'
// Song files are git-ignored, so builds without one simply have no music.
const [musicUrl] = Object.values(import.meta.glob('../assets/*.m4a', { eager: true, query: '?url', import: 'default' }))
const opened = ref(false), playing = ref(false), lightbox = ref(-1), toast = ref('')
const music = ref(null)
const mobileIntroDone = ref(false)
const arriving = ref(false)
const modal = ref(null)
let previousFocus
let previousOverflow
watch(lightbox, async (index) => {
  if (index >= 0) { previousFocus ||= document.activeElement; await nextTick(); modal.value?.querySelector('button')?.focus(); document.body.style.overflow = 'hidden' }
  else { document.body.style.overflow = ''; previousFocus?.focus(); previousFocus = null }
})
function trapModalFocus(e) {
  if (e.key !== 'Tab') return
  const buttons = Array.from(modal.value.querySelectorAll('button'))
  const first = buttons[0], last = buttons.at(-1)
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
}
defineEmits(['refresh'])
const props = defineProps({
  save: { type: Function, required: true },
  guest: { type: Object, required: true },
  details: { type: Object, required: true }
})
const data = props.details
const guest = computed(() => props.guest.name)
const galleryPhotos = computed(() => data.photos.slice(2))
const remaining = ref(Date.parse(data.date) - Date.now())
const currentTime = ref(Date.now())
const clock = computed(() => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(currentTime.value).replace('.', ':'))
const dateParts = computed(() => { const d = new Date(data.date); return { day: new Intl.DateTimeFormat('id-ID', { day: '2-digit', timeZone: 'Asia/Jakarta' }).format(d), month: new Intl.DateTimeFormat('id-ID', { month: '2-digit', timeZone: 'Asia/Jakarta' }).format(d), year: new Intl.DateTimeFormat('id-ID', { year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d), short: new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d), lock: new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jakarta' }).format(d) } })
const counter = computed(() => { const s = Math.max(0, Math.floor(remaining.value / 1000)); return [{ value: Math.floor(s / 86400), label: 'HARI' }, { value: Math.floor(s / 3600) % 24, label: 'JAM' }, { value: Math.floor(s / 60) % 60, label: 'MENIT' }, { value: s % 60, label: 'DETIK' }] })
let interval, toastTimer
function notify(message) { toast.value = message; clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.value = '', 3200) }
async function continueIntro() {
  mobileIntroDone.value = true
  arriving.value = true
  playTing(0.6)
  window.scrollTo(0, 0)
  await nextTick()
  document.querySelector('.notification')?.focus({ preventScroll: true })
}
function open() { arriving.value = false; mobileIntroDone.value = true; opened.value = true; window.scrollTo(0, 0) }
function openMessage() {
  open()
  // Start playback during the tap, while the browser allows audible playback.
  if (music.value?.paused) void toggleMusic()
}
function go(id) { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
watch(opened, (isOpen) => {
  if (!isOpen) music.value?.pause()
})
async function toggleMusic() {
  const player = music.value
  if (!player) return
  if (!player.paused) {
    player.pause()
    return
  }
  try {
    await player.play()
  } catch (error) {
    if (error.name !== 'AbortError') notify('Lagu belum bisa diputar. Coba lagi.')
  }
}
function saveCalendar() {
  const start = new Date(data.date), end = new Date(start.getTime() + 7 * 3600000)
  const fmt = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const escape = s => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ihsan Syifa//Wedding//ID', 'BEGIN:VEVENT', `UID:ihsan-syifa-${fmt(start)}@wedding`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, 'SUMMARY:Pernikahan Ihsan & Syifa', `LOCATION:${escape(data.venue + ', ' + data.address)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); const a = document.createElement('a'); a.href = url; a.download = 'ihsan-syifa.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify('Undangan kalender siap ditambahkan.')
}
async function copyAccount(gift) { if (!gift.number) return; try { await navigator.clipboard.writeText(gift.number); notify('Nomor rekening berhasil disalin.') } catch { notify('Tidak dapat menyalin. Silakan salin nomor secara manual.') } }
function handleKey(e) { if (e.key === 'Escape') lightbox.value = -1; if (lightbox.value < 0) return; if (e.key === 'ArrowRight') lightbox.value = (lightbox.value + 1) % galleryPhotos.value.length; if (e.key === 'ArrowLeft') lightbox.value = (lightbox.value + galleryPhotos.value.length - 1) % galleryPhotos.value.length }
const modelLifecycle = new AbortController()
onMounted(() => { previousOverflow = document.body.style.overflow; interval = setInterval(() => { currentTime.value = Date.now(); remaining.value = Date.parse(data.date) - currentTime.value }, 1000); window.addEventListener('keydown', handleKey); const ctx = document.modelContext; if (ctx?.registerTool) Promise.resolve(ctx.registerTool({ name: 'start_wedding_rsvp', description: 'Buka formulir konfirmasi kehadiran pada undangan Ihsan dan Syifa.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: false }, async execute(input) { if (!input || typeof input !== 'object' || Object.keys(input).length) throw new Error('Input harus objek kosong.'); open(); await nextTick(); go('rsvp'); return { form: 'rsvp', ready: true } } }, { signal: modelLifecycle.signal })).catch(() => {}) })
onBeforeUnmount(() => { clearInterval(interval); clearTimeout(toastTimer); music.value?.pause(); window.removeEventListener('keydown', handleKey); modelLifecycle.abort(); document.body.style.overflow = previousOverflow || '' })
</script>
<template>
  <div class="site-shell" :class="{ 'intro-complete': mobileIntroDone, 'invitation-open': opened }">
    <audio v-if="musicUrl" ref="music" :src="musicUrl" preload="none" loop
      @playing="playing = true" @pause="playing = false" @error="playing = false"></audio>
    <aside class="editorial-panel">
      <div class="editorial-top"><a class="wordmark" href="#" @click.prevent="opened = false">I <span>&</span> S<span class="wordmark-dot">.</span></a><span class="edition-label">THE WEDDING INVITATION</span></div>
      <div class="editorial-copy"><div class="eyebrow"><span></span> SEBUAH AWAL, SELAMANYA</div><h1>Dua hati.<br>Satu <em>cerita.</em></h1><p>Ada satu pesan paling tulus<br>yang ingin kami bagikan istimewa untukmu</p><div class="couple-signature">Ihsan <span>&</span> Syifa</div><div class="editorial-date"><span>{{ dateParts.day }} . {{ dateParts.month }} . {{ dateParts.year }}</span><i></i><span>{{ data.city.toUpperCase() }}</span></div></div>
      <div class="mobile-intro-actions"><div class="mobile-intro-recipient"><span>UNDANGAN KHUSUS UNTUK</span><strong>{{ guest }}</strong></div><button class="primary-button" @click="continueIntro">Lihat pesan undangan <ArrowRight :size="17"/></button></div>
      <div class="editorial-bottom"><span>DIKIRIM DENGAN SEPENUH HATI</span><Heart :size="17"/><span>UNTUKMU.</span></div><div class="side-decoration">forever starts here</div>
    </aside>
    <main class="phone-column" :class="{ 'is-open': opened }">
      <div class="phone-frame">
        <section v-if="!opened" class="lock-screen" aria-label="Pesan undangan pernikahan">
          <img class="lock-photo" :src="data.photos[0].src" :alt="data.photos[0].alt" fetchpriority="high"/><div class="lock-shade"></div>
          <div class="phone-status"><span>{{ clock }}</span><div><Signal :size="15"/><Wifi :size="16"/><BatteryFull :size="21"/></div></div>
          <div class="lock-clock"><LockKeyhole :size="21"/><span>{{ dateParts.lock }}</span><strong>{{ clock }}</strong><div class="clock-caption">a little message, a lifetime of love.</div></div>
          <div class="lock-invitation"><div class="lock-kicker">THE WEDDING OF</div><h2>Ihsan <span>&</span> Syifa</h2><p>{{ dateParts.short }} · {{ data.city }}</p></div>
          <button class="notification" :class="{ arriving }" @click="openMessage"><div class="notification-head"><span><MessageCircle :size="16" fill="currentColor"/> SEBUAH PESAN BAHAGIA</span><small>sekarang</small></div><div class="notification-body"><div class="avatar small">I<span>&</span>S</div><div><strong>Ihsan & Syifa <Heart :size="12" fill="currentColor"/></strong><p>Kami punya kabar bahagia untukmu…</p></div><ChevronRight :size="21"/></div></button>
          <button class="open-message" @click="openMessage">Buka pesan <ArrowRight :size="18"/></button><span class="lock-note"><LockKeyhole :size="11"/> Sebuah undangan khusus untukmu</span><div class="home-indicator"></div>
        </section>
        <template v-else>
          <ChatHeader :has-music="!!musicUrl" :playing="playing" @back="opened = false" @music="toggleMusic" @navigate="go"/>
          <div class="chat-timeline">
            <div class="chat-date">SEBUAH HARI YANG ISTIMEWA</div><div class="encryption-note"><LockKeyhole :size="11"/> Pesan ini dikirim dengan cinta dan doa. <Heart :size="11"/></div>
            <ChatBubble><p>Assalamu’alaikum<br>Warahmatullahi Wabarakatuh 🌿</p></ChatBubble>
            <ChatBubble time="09.42"><p>Halo, <strong class="greeting-name">{{ guest }}</strong>!<br>Ada kabar bahagia yang ingin kami bagi.</p><p>Dengan izin Allah dan restu keluarga,<br>kami akan memulai perjalanan baru.<br>Dan kami ingin mengajakmu menjadi bagian dari cerita ini. 🤍</p></ChatBubble>
            <ChatBubble time="09.42" no-time><div class="profile-cover"><img :src="data.photos[1].src" :alt="data.photos[1].alt" loading="lazy"/><div><span>WE'RE GETTING MARRIED</span><h2>Ihsan <em>&</em> Syifa</h2></div><span class="photo-count"><Image :size="12"/> {{ data.photos.length }} ilustrasi</span></div><div class="profile-details"><div class="card-eyebrow">BISMILLAHIRRAHMANIRRAHIM</div><h3>{{ data.groom.name }}</h3><div class="couple-ampersand">&</div><h3>{{ data.bride.name }}</h3><p>Dengan penuh rasa syukur, kami mengundang Anda<br>untuk merayakan hari bahagia kami.</p><span class="inline-time">09.42</span></div></ChatBubble>
            <ChatBubble no-time><figure class="verse-card"><div class="verse-ornament"><span></span><Heart :size="16"/><span></span></div><p class="verse-arabic" lang="ar" dir="rtl">وَجَعَلَ بَيْنَكُمْ مَوَدَّةً وَرَحْمَةً</p><blockquote>“… agar kamu cenderung dan merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.”</blockquote><figcaption><a href="https://quran.com/id/bangsa-romawi/21" target="_blank" rel="noopener noreferrer">QS. Ar-Rum · 21 <ArrowUpRight :size="11"/></a></figcaption></figure></ChatBubble>
            <ChatBubble time="09.43"><p>Catat tanggalnya, ya.<br>Kami tidak sabar bertemu denganmu! ✨</p></ChatBubble>
            <div id="event" class="section-anchor"><ChatBubble no-time><div class="event-card"><div class="card-eyebrow"><CalendarDays :size="13"/> SAVE OUR DATE</div><h2>Hari bahagia kami</h2><p class="event-date">{{ data.dateLabel }}</p><div class="event-times"><div v-for="(event, i) in data.events" :key="event.name"><span class="event-symbol">{{ i === 0 ? '♧' : '♡' }}</span><strong>{{ event.name }}</strong><small>{{ event.time }}</small></div></div><div class="venue"><MapPin :size="18"/><div><strong>{{ data.venue }}</strong><p>{{ data.address }}</p></div></div><a :href="data.mapsUrl" target="_blank" rel="noopener noreferrer" class="primary-button">Lihat lokasi <ArrowUpRight :size="17"/></a><button class="calendar-link" @click="saveCalendar"><CalendarDays :size="14"/> Tambahkan ke kalender</button><div class="countdown"><div v-for="item in counter" :key="item.label"><strong>{{ String(item.value).padStart(2, '0') }}</strong><small>{{ item.label }}</small></div></div><span v-if="data.demo" class="example-label">Tanggal & lokasi contoh</span></div></ChatBubble></div>
            <ChatBubble time="09.43"><p>Agar hari itu terasa makin harmonis,<br>berikut nuansa warna yang kami rekomendasikan sebagai pilihan busana. 🤍</p></ChatBubble>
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
            <ChatBubble time="09.44"><p>Sebelum tiba di hari itu,<br>kami ingin membagikan beberapa <em>frame</em> kecil dari perjalanan kami. 📸</p></ChatBubble>
            <div id="gallery" class="section-anchor"><ChatBubble no-time><div class="gallery-grid"><button v-for="(photo, i) in galleryPhotos" :key="photo.src" @click="lightbox = i" :aria-label="`Perbesar foto ${i + 1}`"><img :src="photo.src" :alt="photo.alt" loading="lazy"/><span><Image :size="14"/></span></button></div><div class="gallery-caption"><span>Little moments, endless love. 🤍</span><small>09.44</small></div></ChatBubble></div>
            <ChatBubble time="09.45"><p>Kehadiran dan doa baikmu adalah hadiah<br>yang paling berarti untuk kami. 🤍</p><p>Boleh kabari kami, kamu akan hadir?</p></ChatBubble>
            <div id="rsvp" class="section-anchor"><ChatBubble no-time><RsvpCard :guest="props.guest" :save="props.save" @refresh="$emit('refresh')" @saved="notify('Terima kasih! Konfirmasi Anda sudah tersimpan.')"/></ChatBubble></div>
            <ChatBubble time="09.46"><p>Bagi yang ingin berbagi tanda kasih,<br>kami menyiapkan amplop digital ini.<br>Terima kasih atas setiap perhatianmu. 💌</p></ChatBubble>
            <ChatBubble no-time><div class="gift-card"><div class="card-eyebrow"><Heart :size="13"/> A LITTLE TOKEN OF LOVE</div><h2>Tanda kasih</h2><div v-for="gift in data.gifts" :key="gift.bank" class="bank-card"><div><strong class="bank-name">{{ gift.bank }}</strong><Heart :size="17"/></div><span class="account-number">{{ gift.number || 'Segera diinformasikan' }}</span><small>a.n. {{ gift.owner }}</small><button v-if="gift.number" @click="copyAccount(gift)">Salin nomor rekening <CheckCheck :size="15"/></button><span v-else class="bank-pending">Informasi rekening menyusul</span></div></div></ChatBubble>
            <ChatBubble time="09.47"><p>Merupakan kebahagiaan bagi kami apabila<br>Anda berkenan hadir dan memberikan<br>doa restu untuk pernikahan kami.</p><p>Sampai bertemu di hari bahagia.<br><strong>Dengan cinta, Ihsan & Syifa 🤍</strong></p><p>Wassalamu’alaikum<br>Warahmatullahi Wabarakatuh.</p></ChatBubble>
            <div class="chat-ending"><Heart :size="20"/><span>THE BEGINNING OF OUR FOREVER</span><p>Ihsan & Syifa</p><small v-if="data.demo">Pratinjau undangan · detail acara contoh</small></div>
          </div>
          <nav class="chat-composer" aria-label="Navigasi cepat"><button @click="go('rsvp')"><Heart :size="18"/><span>Kirim doa & konfirmasi kehadiran…</span></button><button class="send-shortcut" @click="go('rsvp')" aria-label="Ke formulir RSVP"><Send :size="19"/></button></nav>
        </template>
      </div>
      <div class="phone-footer"><span><LockKeyhole :size="11"/> A PRIVATE INVITATION</span><span>MADE WITH <Heart :size="11"/> LOVE</span></div>
    </main>
    <div class="desktop-scroll-hint" v-if="opened"><span>SCROLL TO READ</span><ArrowDown :size="16"/></div>
    <Transition name="toast"><div v-if="toast" class="toast-message" role="status"><CheckCheck :size="17"/>{{ toast }}</div></Transition>
    <div v-if="lightbox >= 0" ref="modal" class="lightbox" @keydown="trapModalFocus" role="dialog" aria-modal="true" aria-label="Galeri foto" @click.self="lightbox = -1"><button class="lightbox-close" @click="lightbox = -1" aria-label="Tutup galeri" autofocus><X/></button><button @click="lightbox = (lightbox + galleryPhotos.length - 1) % galleryPhotos.length" aria-label="Foto sebelumnya"><ChevronLeft/></button><img :src="galleryPhotos[lightbox].src" :alt="galleryPhotos[lightbox].alt"/><button @click="lightbox = (lightbox + 1) % galleryPhotos.length" aria-label="Foto berikutnya"><ChevronRight/></button><span>{{ lightbox + 1 }} / {{ galleryPhotos.length }}</span></div>
  </div>
</template>

<style scoped>
.greeting-name { overflow-wrap: anywhere; }
.rsvp-quota { display: block; margin-top: 7px; }
.rsvp-success .primary-button { margin-top: 18px; }
</style>
