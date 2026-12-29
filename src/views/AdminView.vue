<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import { ChevronRight, Search } from 'lucide-vue-next'
import AttendanceSummary from '../components/AttendanceSummary.vue'
import GuestDetail from '../components/GuestDetail.vue'
import GuestImport from '../components/GuestImport.vue'
import SidePanel from '../components/SidePanel.vue'
import { filterGuests, linkMessage, codeMessage } from '../lib/admin.js'
import { deadlineLabel } from '../lib/rsvp-deadline.js'

const answers = [['', 'Semua'], ['yes', 'Hadir'], ['no', 'Tidak hadir'], ['none', 'Belum menjawab']]
const panelTitles = { guest: 'Tambah tamu', group: 'Kelola kelompok', created: 'Kode akses' }
const origin = typeof window === 'undefined' ? '' : window.location.origin
const props = defineProps({ store: { type: Object, required: true } })
const state = props.store.state
const password = ref(''), loginBusy = ref(false), selectedId = ref(null), panel = ref(''), busy = ref(false), error = ref(''), duplicate = ref(false), code = ref(''), createdGuest = ref(null), copyError = ref('')
const newGuest = ref(null), groupName = ref(''), groupId = ref(''), deadline = ref('')
const guests = computed(() => state.data ? filterGuests(state.data.guests, state.filters) : [])
const selected = computed(() => state.data?.guests.find(g => g.id === selectedId.value))
watch(() => state.view, view => { if (view !== 'dashboard') { selectedId.value = null; panel.value = ''; code.value = ''; createdGuest.value = null; password.value = '' } })
watch(() => newGuest.value?.name, () => { duplicate.value = false })
onMounted(() => props.store.load())
async function login() {
  if (loginBusy.value) return
  loginBusy.value = true
  try { await props.store.login(password.value); password.value = '' } finally { loginBusy.value = false }
}
function addGuest() { selectedId.value = null; code.value = ''; createdGuest.value = null; error.value = ''; newGuest.value = { id: crypto.randomUUID(), name: '', quota: 1, groupId: null }; panel.value = 'guest' }
function openGuest(id) { panel.value = ''; error.value = ''; selectedId.value = id }
function openGroups() { selectedId.value = null; error.value = ''; groupId.value = ''; groupName.value = ''; panel.value = 'group' }
function closePanel() { panel.value = ''; code.value = ''; createdGuest.value = null; error.value = '' }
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
    <section v-if="state.view === 'login'" class="login">
      <p class="monogram" aria-hidden="true">I <em>&amp;</em> S</p>
      <h1>Admin undangan</h1>
      <p>Masukkan password admin untuk mengelola undangan.</p>
      <form @submit.prevent="login"><label>Password <input v-model="password" type="password" autocomplete="current-password" required/></label><p v-if="state.message" role="alert" class="notice">{{ state.message }}</p><button class="btn btn-primary" :disabled="loginBusy">{{ loginBusy ? 'Memeriksa…' : 'Masuk' }}</button></form>
    </section>
    <section v-else-if="state.view === 'loading'" class="login">
      <p class="monogram" aria-hidden="true">I <em>&amp;</em> S</p>
      <p v-if="state.loadError" role="alert" class="notice">{{ state.loadError }}</p><p v-else>Memuat daftar tamu…</p>
      <button v-if="state.loadError" type="button" class="btn btn-primary" @click="store.load()">Coba lagi</button>
    </section>
    <template v-else-if="state.data">
      <header class="admin-top">
        <div><p class="couple">Ihsan <em>&amp;</em> Syifa</p><h1>Admin undangan</h1></div>
        <div class="row"><button type="button" class="btn" :disabled="state.loading || state.codeBusy" @click="store.load()">Muat ulang</button><button type="button" class="btn btn-quiet" :disabled="state.codeBusy" @click="store.logout()">Keluar</button></div>
      </header>
      <p v-if="state.message" role="alert" class="notice">{{ state.message }}</p>
      <div v-if="state.stale" class="notice" role="alert">{{ state.staleMessage }} <button type="button" class="btn" :disabled="state.codeBusy" @click="store.load()">Coba lagi</button></div>
      <p v-if="error && !panel && !selected" role="alert" class="notice">{{ error }}</p>
      <AttendanceSummary :summary="state.data.summary"/>
      <section class="deadline" aria-labelledby="deadline-title">
        <div><h2 id="deadline-title">Batas RSVP</h2><p>{{ deadlineLabel(state.data.rsvpDeadline) || 'Tanpa batas waktu' }}</p></div>
        <form class="row" @submit.prevent="saveDeadline(deadline)"><label>Tanggal batas <input v-model="deadline" type="date" required/></label><button class="btn btn-primary" :disabled="busy">Simpan batas</button><button type="button" class="btn btn-quiet" :disabled="busy" @click="deadline = ''; saveDeadline(null)">Kosongkan batas</button></form>
      </section>
      <section class="guests" aria-labelledby="guests-title">
        <div class="guests-head"><h2 id="guests-title">Daftar tamu</h2><div class="row"><button type="button" class="btn" :disabled="state.codeBusy" @click="openGroups">Kelola kelompok</button><button type="button" class="btn" :disabled="state.codeBusy" @click="selectedId = null; error = ''; panel = 'import'">Impor Excel/CSV</button><button type="button" class="btn btn-primary" :disabled="state.codeBusy" @click="addGuest">Tambah tamu</button></div></div>
        <div class="answer-tabs" role="group" aria-label="RSVP"><button v-for="[value, label] in answers" :key="value" type="button" :aria-pressed="state.filters.rsvp === value" @click="state.filters.rsvp = value">{{ label }}</button></div>
        <div class="filters">
          <label class="search">Cari nama <span><Search :size="18" aria-hidden="true"/><input v-model="state.filters.name" type="search"/></span></label>
          <label>Kelompok <select v-model="state.filters.group"><option value="">Semua</option><option value="none">Tanpa kelompok</option><option v-for="group in state.data.groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label>
          <label>Pengiriman <select v-model="state.filters.sent"><option value="">Semua</option><option value="yes">Terkirim</option><option value="no">Belum terkirim</option></select></label>
          <label>Status <select v-model="state.filters.active"><option value="">Semua</option><option value="yes">Aktif</option><option value="no">Nonaktif</option></select></label>
        </div>
        <div v-if="!state.data.guests.length" class="empty"><p class="empty-title">Belum ada tamu.</p><p>Tamu yang Anda tambahkan akan muncul di sini, lengkap dengan jawaban RSVP-nya.</p></div>
        <div v-else-if="!guests.length" class="empty"><p class="empty-title">Tidak ada tamu yang cocok.</p><button type="button" class="btn" @click="store.clearFilters()">Hapus filter</button></div>
        <ul v-else class="guest-list">
          <li v-for="guest in guests" :key="guest.id"><button type="button" :class="{ inactive: !guest.active }" :disabled="state.codeBusy" @click="openGuest(guest.id)">
            <span class="initial" aria-hidden="true">{{ Array.from(guest.name)[0] }}</span>
            <span class="who"><b>{{ guest.name }}</b><small>{{ state.data.groups.find(group => group.id === guest.groupId)?.name || 'Tanpa kelompok' }} · Kuota {{ guest.quota }}</small></span>
            <span class="tags">
              <span v-if="!guest.active" class="tag">Nonaktif</span>
              <span class="tag" :class="{ sent: guest.sent }">{{ guest.sent ? 'Terkirim' : 'Belum terkirim' }}</span>
              <span class="tag" :class="guest.rsvp?.attendance">{{ guest.rsvp ? (guest.rsvp.attendance === 'yes' ? `Hadir ${guest.rsvp.guests} orang` : 'Tidak hadir') : 'Belum menjawab' }}</span>
              <span v-if="guest.rsvp?.filledByAdmin" class="tag">Diisi admin</span>
              <span v-if="guest.rsvp?.guests > guest.quota" class="tag over">Melebihi kuota</span>
            </span>
            <ChevronRight :size="18" aria-hidden="true"/>
          </button></li>
        </ul>
      </section>
      <GuestDetail v-if="selected" :key="selected.id" :guest="selected" :groups="state.data.groups" :store="store" :notice="error" @close="selectedId = null; error = ''"/>
      <GuestImport v-if="panel === 'import'" :store="store" @close="panel = ''"/>
      <SidePanel v-else-if="panel" :title="panelTitles[panel]" :locked="busy" :keep-on-escape="panel === 'created'" @close="closePanel">
        <form v-if="panel === 'guest'" @submit.prevent="submitGuest()"><label>Nama <input v-model="newGuest.name" required/></label><label>Kuota <select v-model.number="newGuest.quota"><option v-for="n in 3" :key="n" :value="n">{{ n }} orang</option></select></label><label>Kelompok <select v-model="newGuest.groupId"><option :value="null">Tanpa kelompok</option><option v-for="group in state.data.groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><div v-if="duplicate" class="notice" role="alert"><p>Nama ini sudah dipakai undangan lain.</p><button type="button" class="btn" :disabled="busy" @click="submitGuest(true)">Tetap simpan</button></div><button class="btn btn-primary" :disabled="busy">Simpan tamu</button></form>
        <form v-else-if="panel === 'group'" @submit.prevent="saveGroup"><label>Kelompok <select v-model="groupId" @change="groupName = state.data.groups.find(g => g.id === groupId)?.name || ''"><option value="">Tambah kelompok</option><option v-for="group in state.data.groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><label>Nama kelompok <input v-model="groupName" required/></label><button class="btn btn-primary" :disabled="busy">Simpan kelompok</button></form>
        <template v-else-if="createdGuest">
          <p class="notice">Kode ini hanya tampil sekali. Salin sebelum menutup panel.</p>
          <h3>Pesan tautan</h3><p class="copy-text">{{ linkMessage(createdGuest, origin) }}</p><button type="button" class="btn" @click="copy(linkMessage(createdGuest, origin))">Salin pesan tautan</button>
          <h3>Pesan kode</h3><p class="copy-text">{{ codeMessage(code) }}</p><button type="button" class="btn" @click="copy(codeMessage(code))">Salin pesan kode</button>
          <p v-if="copyError" role="alert" class="notice">{{ copyError }}</p>
        </template>
        <p v-if="error" role="alert" class="notice">{{ error }}</p>
      </SidePanel>
    </template>
  </main>
</template>
