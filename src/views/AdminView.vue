<script setup>
import { computed, ref, watch, nextTick, onMounted } from 'vue'
import GuestDetail from '../components/GuestDetail.vue'
import { filterGuests, linkMessage, codeMessage } from '../lib/admin.js'

const origin = typeof window === 'undefined' ? '' : window.location.origin
const props = defineProps({ store: { type: Object, required: true } })
const state = props.store.state
const password = ref(''), loginBusy = ref(false), selectedId = ref(null), panel = ref(''), panelElement = ref(null), busy = ref(false), error = ref(''), duplicate = ref(false), code = ref(''), createdGuest = ref(null), copyError = ref('')
const newGuest = ref(null), groupName = ref(''), groupId = ref(''), deadline = ref('')
const guests = computed(() => state.data ? filterGuests(state.data.guests, state.filters) : [])
const selected = computed(() => state.data?.guests.find(g => g.id === selectedId.value))
watch(() => state.view, view => { if (view !== 'dashboard') { selectedId.value = null; panel.value = ''; code.value = ''; createdGuest.value = null; password.value = '' } })
watch(() => newGuest.value?.name, () => { duplicate.value = false })
watch(panel, async value => { if (value) { await nextTick(); panelElement.value?.focus() } })
onMounted(() => props.store.load())
async function login() {
  if (loginBusy.value) return
  loginBusy.value = true
  try { await props.store.login(password.value); password.value = '' } finally { loginBusy.value = false }
}
function addGuest() { selectedId.value = null; code.value = ''; createdGuest.value = null; error.value = ''; newGuest.value = { id: crypto.randomUUID(), name: '', quota: 1, groupId: null }; panel.value = 'guest' }
async function submitGuest(allowDuplicate = false) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    const result = await props.store.createGuest({ ...newGuest.value, allowDuplicate })
    if (result.ok) { createdGuest.value = result.data.guest; code.value = result.data.accessCode; panel.value = 'created'; duplicate.value = false }
    else if (result.existing) { selectedId.value = result.existing.id; panel.value = ''; error.value = 'Undangan sudah tersimpan. Buat kode baru dari rincian tamu.' }
    else if (result.code === 'duplicate_name') duplicate.value = true
    else error.value = result.error || 'Hasil penyimpanan belum diketahui. Coba lagi dengan isian yang sama.'
  } finally { busy.value = false }
}
async function action(route, body) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { const result = await props.store.act(route, body); if (!result.ok) error.value = result.error || 'Data belum bisa diproses. Silakan coba lagi.'; return result }
  finally { busy.value = false }
}
async function saveGroup() {
  const result = await action(groupId.value ? 'group-update' : 'group-create', groupId.value ? { id: groupId.value, name: groupName.value } : { name: groupName.value })
  if (result?.ok) { groupName.value = ''; groupId.value = ''; panel.value = '' }
}
async function saveDeadline(value) { await action('deadline', { rsvpDeadline: value || null }) }
async function copy(text) { copyError.value = ''; try { await navigator.clipboard.writeText(text) } catch { copyError.value = 'Tidak dapat menyalin. Silakan salin secara manual.' } }
</script>
<template>
  <main class="admin-shell">
    <header class="top"><div><p class="eyebrow">IHSAN &amp; SYIFA</p><h1>Admin undangan</h1></div><button v-if="state.view === 'dashboard'" type="button" :disabled="state.codeBusy" @click="store.logout()">Keluar</button></header>
    <section v-if="state.view === 'login'" class="box login"><h2>Masuk</h2><p>Masukkan password admin untuk mengelola undangan.</p><form @submit.prevent="login"><label>Password <input v-model="password" type="password" autocomplete="current-password" required/></label><p v-if="state.message" role="alert">{{ state.message }}</p><button class="primary-button" :disabled="loginBusy">{{ loginBusy ? 'Memeriksa…' : 'Masuk' }}</button></form></section>
    <section v-else-if="state.view === 'loading'" class="box"><p v-if="state.loadError" role="alert">{{ state.loadError }}</p><p v-else>Memuat daftar tamu…</p><button v-if="state.loadError" type="button" @click="store.load()">Coba lagi</button></section>
    <template v-else-if="state.data">
      <p v-if="state.message" role="alert" class="warning">{{ state.message }}</p>
      <div v-if="state.stale" class="box warning" role="alert">{{ state.staleMessage }} <button type="button" :disabled="state.codeBusy" @click="store.load()">Coba lagi</button></div>
      <p v-if="error && !panel" role="alert" class="warning">{{ error }}</p>
      <section class="box"><div class="section-head"><h2>Ringkasan kehadiran</h2><button type="button" :disabled="state.loading || state.codeBusy" @click="store.load()">Muat ulang</button></div><div class="summary"><div>Aktif <strong>{{ state.data.summary.active }}</strong></div><div>Hadir <strong>{{ state.data.summary.attending }}</strong></div><div>Jumlah hadir <strong>{{ state.data.summary.attendingPeople }}</strong></div><div>Tidak hadir <strong>{{ state.data.summary.declined }}</strong></div><div>Belum menjawab <strong>{{ state.data.summary.unanswered }}</strong></div><div>Belum terkirim <strong>{{ state.data.summary.unsent }}</strong></div><div>Nonaktif <strong>{{ state.data.summary.inactive }}</strong></div></div></section>
      <section class="box"><h2>Batas RSVP</h2><p>{{ state.data.rsvpDeadline || 'Tanpa batas waktu' }}</p><form class="row" @submit.prevent="saveDeadline(deadline)"><label>Tanggal batas <input v-model="deadline" type="date" required/></label><button :disabled="busy">Simpan batas</button><button type="button" :disabled="busy" @click="deadline = ''; saveDeadline(null)">Kosongkan batas</button></form></section>
      <section class="box"><div class="section-head"><h2>Daftar tamu</h2><div class="row"><button type="button" :disabled="state.codeBusy" @click="addGuest">Tambah tamu</button><button type="button" :disabled="state.codeBusy" @click="selectedId = null; groupId = ''; groupName = ''; panel = 'group'">Kelola kelompok</button></div></div>
        <div class="filters"><label>Cari nama <input v-model="state.filters.name" type="search"/></label><label>RSVP <select v-model="state.filters.rsvp"><option value="">Semua</option><option value="yes">Hadir</option><option value="no">Tidak hadir</option><option value="none">Belum menjawab</option></select></label><label>Kelompok <select v-model="state.filters.group"><option value="">Semua</option><option value="none">Tanpa kelompok</option><option v-for="group in state.data.groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><label>Pengiriman <select v-model="state.filters.sent"><option value="">Semua</option><option value="yes">Terkirim</option><option value="no">Belum terkirim</option></select></label><label>Status <select v-model="state.filters.active"><option value="">Semua</option><option value="yes">Aktif</option><option value="no">Nonaktif</option></select></label></div>
        <div v-if="!state.data.guests.length" class="empty"><p>Belum ada tamu.</p><button type="button" :disabled="state.codeBusy" @click="addGuest">Tambah tamu</button></div>
        <div v-else-if="!guests.length" class="empty"><p>Tidak ada tamu yang cocok.</p><button type="button" @click="store.clearFilters()">Hapus filter</button></div>
        <ul v-else class="guest-list"><li v-for="guest in guests" :key="guest.id"><button type="button" :disabled="state.codeBusy" @click="panel = ''; selectedId = guest.id"><strong>{{ guest.name }}</strong><span>{{ state.data.groups.find(group => group.id === guest.groupId)?.name || 'Tanpa kelompok' }} · Kuota {{ guest.quota }}</span><span>{{ guest.active ? 'Aktif' : 'Nonaktif' }} · {{ guest.sent ? 'Terkirim' : 'Belum terkirim' }} · {{ guest.rsvp ? (guest.rsvp.attendance === 'yes' ? `Hadir ${guest.rsvp.guests} orang` : 'Tidak hadir') : 'Belum menjawab' }} <span v-if="guest.rsvp?.filledByAdmin">· Diisi admin</span> <span v-if="guest.rsvp?.guests > guest.quota" class="warning">· Melebihi kuota</span></span></button></li></ul>
        <GuestDetail v-if="selected" :key="selected.id" :guest="selected" :groups="state.data.groups" :store="store" @close="selectedId = null"/>
        <section v-if="panel" ref="panelElement" class="subpanel" tabindex="-1">
          <div class="section-head"><h3>{{ panel === 'guest' ? 'Tambah tamu' : panel === 'group' ? 'Kelola kelompok' : 'Kode akses' }}</h3><button type="button" :disabled="busy" @click="panel = ''; code = ''; createdGuest = null">Tutup</button></div>
          <form v-if="panel === 'guest'" @submit.prevent="submitGuest()"><label>Nama <input v-model="newGuest.name" required/></label><label>Kuota <select v-model.number="newGuest.quota"><option v-for="n in 3" :key="n" :value="n">{{ n }}</option></select></label><label>Kelompok <select v-model="newGuest.groupId"><option :value="null">Tanpa kelompok</option><option v-for="group in state.data.groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><button class="primary-button" :disabled="busy">Simpan tamu</button><div v-if="duplicate" class="warning"><p>Nama ini sudah dipakai undangan lain.</p><button type="button" :disabled="busy" @click="submitGuest(true)">Tetap simpan</button></div></form>
          <form v-else-if="panel === 'group'" @submit.prevent="saveGroup"><label>Kelompok <select v-model="groupId" @change="groupName = state.data.groups.find(g => g.id === groupId)?.name || ''"><option value="">Tambah kelompok</option><option v-for="group in state.data.groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><label>Nama kelompok <input v-model="groupName" required/></label><button :disabled="busy">Simpan kelompok</button></form>
          <template v-else-if="createdGuest"><p class="copy-text">{{ linkMessage(createdGuest, origin) }}</p><button type="button" @click="copy(linkMessage(createdGuest, origin))">Salin pesan tautan</button><p class="copy-text">{{ codeMessage(code) }}</p><button type="button" @click="copy(codeMessage(code))">Salin pesan kode</button><p v-if="copyError" role="alert">{{ copyError }}</p></template>
          <p v-if="error" role="alert" class="warning">{{ error }}</p>
        </section>
      </section>
    </template>
  </main>
</template>
<style scoped>
.admin-shell { width: min(1100px, 100%); margin: auto; padding: 24px 16px 60px; color: #352a27; }
.top, .section-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.top h1 { font-size: clamp(2rem, 6vw, 3.2rem); }
.eyebrow { color: #7d3040; letter-spacing: .12em; font-size: .75rem; }
.box, .subpanel { padding: 1.25rem; margin-top: 1rem; background: #fffdf9; border: 1px solid #ded3c7; border-radius: 14px; }
.login { max-width: 430px; margin: 4rem auto; }
form, label { display: grid; gap: .5rem; }
form { margin-top: 1rem; }
input, select, button { min-width: 0; padding: .65rem; font: inherit; }
button { cursor: pointer; }
.summary, .filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: .75rem; margin-top: 1rem; }
.summary div { padding: .8rem; background: #f5eee8; border-radius: 8px; }
.summary strong { display: block; font-size: 1.4rem; }
.row { display: flex; gap: .5rem; flex-wrap: wrap; align-items: end; }
.guest-list { padding: 0; list-style: none; }
.guest-list li + li { border-top: 1px solid #e5dcd4; }
.guest-list button { width: 100%; text-align: left; display: grid; gap: .25rem; border: 0; background: transparent; overflow-wrap: anywhere; }
.guest-list span { font-size: .9rem; }
.warning { color: #8b233a; }
.copy-text { overflow-wrap: anywhere; user-select: text; }
</style>
