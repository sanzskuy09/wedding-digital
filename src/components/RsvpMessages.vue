<script setup>
import { computed, ref, watch } from 'vue'
import { MessageCircleHeart } from 'lucide-vue-next'
import { savedLabel } from '../lib/admin.js'

const props = defineProps({ guests: { type: Array, required: true } })
const page = ref(1), expanded = ref([])
const pageSize = 3, messageLimit = 240
const messages = computed(() => props.guests
  .filter(guest => guest.rsvp?.message?.trim())
  .slice()
  .sort((a, b) => (b.rsvp.updatedAt || '').localeCompare(a.rsvp.updatedAt || '')))
const pageCount = computed(() => Math.ceil(messages.value.length / pageSize))
const visibleMessages = computed(() => messages.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(pageCount, count => { if (page.value > count) page.value = Math.max(1, count) })
function toggleMessage(id) {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter(item => item !== id) : [...expanded.value, id]
}
</script>

<template>
  <section class="rsvp-messages" aria-labelledby="messages-title">
    <div class="messages-heading">
      <div><h2 id="messages-title">Ucapan untuk Ihsan &amp; Syifa</h2><p>Doa dan pesan dari para tamu</p></div>
      <span class="messages-count">{{ messages.length }} ucapan</span>
    </div>
    <div v-if="!messages.length" class="empty"><MessageCircleHeart :size="28" aria-hidden="true"/><p class="empty-title">Belum ada ucapan.</p><p>Pesan dari tamu yang mengisi RSVP akan muncul di sini.</p></div>
    <ul v-else class="messages-list">
      <li v-for="guest in visibleMessages" :key="guest.id" class="message-card">
        <div class="message-content"><blockquote>{{ guest.rsvp.message.length > messageLimit && !expanded.includes(guest.id) ? guest.rsvp.message.slice(0, messageLimit) + '…' : guest.rsvp.message }}</blockquote><button v-if="guest.rsvp.message.length > messageLimit" type="button" class="message-expand" :aria-expanded="expanded.includes(guest.id)" @click="toggleMessage(guest.id)">{{ expanded.includes(guest.id) ? 'Ringkas ucapan' : 'Baca selengkapnya' }}</button></div>
        <div class="message-sender"><span class="initial" aria-hidden="true">{{ Array.from(guest.name)[0] }}</span><div><b>{{ guest.name }}</b><small>{{ savedLabel(guest.rsvp.updatedAt) }}</small></div></div>
      </li>
    </ul>
    <nav v-if="pageCount > 1" class="messages-pages" aria-label="Halaman ucapan">
      <button type="button" class="btn" :disabled="page === 1" @click="page--">Sebelumnya</button>
      <span aria-live="polite">Halaman {{ page }} dari {{ pageCount }}</span>
      <button type="button" class="btn" :disabled="page === pageCount" @click="page++">Berikutnya</button>
    </nav>
  </section>
</template>
