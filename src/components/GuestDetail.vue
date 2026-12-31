<script setup>
import { ref, watch } from 'vue'
import SidePanel from './SidePanel.vue'
import { linkMessage, invitationMessage, rsvpForm, savedLabel, createCodePanel } from '../lib/admin.js'

const origin = typeof window === 'undefined' ? '' : window.location.origin
const props = defineProps({ guest: { type: Object, required: true }, groups: { type: Array, required: true }, store: { type: Object, required: true }, notice: { type: String, default: '' } })
const emit = defineEmits(['close'])
const busy = ref(false), error = ref(''), duplicate = ref(false), confirmCode = ref(false), copyError = ref(''), editingRsvp = ref(false), conflict = ref(null)
const confirmDelete = ref(false)
const { code, replace: replaceCode } = createCodePanel(value => { props.store.state.codeBusy = value })
const form = ref({ name: props.guest.name, quota: props.guest.quota, groupId: props.guest.groupId })
const answer = ref(rsvpForm(props.guest))
watch(() => form.value.name, () => { duplicate.value = false })
async function run(route, body) {
  if (busy.value) return null
  busy.value = true; error.value = ''
  try { const result = await props.store.act(route, body); if (!result.ok) error.value = result.error || 'Data belum bisa diproses. Silakan coba lagi.'; return result }
  finally { busy.value = false }
}
async function saveGuest(allowDuplicate = false) {
  const result = await run('guest-update', { id: props.guest.id, ...form.value, allowDuplicate })
  if (result?.code === 'duplicate_name') duplicate.value = true
  else if (result?.ok) duplicate.value = false
}
async function toggle(field) { await run(`guest-${field}`, { id: props.guest.id, [field]: !props.guest[field] }) }
async function deleteGuest() {
  const result = await run('guest-delete', { id: props.guest.id })
  if (result?.ok) emit('close')
}
async function newCode() {
  const result = await replaceCode(() => run('guest-code', { id: props.guest.id, codeRevision: props.guest.codeRevision }))
  confirmCode.value = false
  if (!result?.ok && (result?.lost || result?.code === 'code_conflict')) error.value = 'Kode lama mungkin sudah tidak berlaku. Buat kode baru sekali lagi.'
}
async function saveRsvp() {
  const result = await run('guest-rsvp', { id: props.guest.id, ...answer.value, guests: answer.value.attendance === 'no' ? 0 : answer.value.guests })
  if (result?.code === 'rsvp_conflict') conflict.value = result.data.rsvp
  if (result?.ok) { editingRsvp.value = false; conflict.value = null }
}
async function copy(text) {
  copyError.value = ''
  try { await navigator.clipboard.writeText(text) } catch { copyError.value = 'Tidak dapat menyalin. Silakan salin secara manual.' }
}
</script>
<template>
  <SidePanel title="Rincian tamu" :locked="store.state.codeBusy" :keep-on-escape="Boolean(code)" @close="emit('close')">
    <p class="detail-name">{{ guest.name }}</p>
    <div class="tags"><span class="tag">{{ guest.active ? 'Aktif' : 'Nonaktif' }}</span><span class="tag" :class="{ sent: guest.sent }">{{ guest.sent ? 'Terkirim' : 'Belum terkirim' }}</span><span v-if="guest.rsvp?.guests > guest.quota" class="tag over">Melebihi kuota</span></div>
    <p v-if="error || copyError || notice" role="alert" class="notice pinned">{{ error || copyError || notice }}</p>
    <div v-if="store.state.stale" role="alert" class="notice"><p>{{ store.state.staleMessage }}</p><button type="button" class="btn" :disabled="store.state.codeBusy || store.state.loading" @click="store.load()">Coba lagi</button></div>
    <div class="row"><button type="button" class="btn" :disabled="busy" @click="toggle('sent')">{{ guest.sent ? 'Batalkan terkirim' : 'Tandai terkirim' }}</button><button type="button" class="btn btn-quiet" :disabled="busy" @click="toggle('active')">{{ guest.active ? 'Nonaktifkan' : 'Aktifkan' }}</button></div>
    <div v-if="!guest.active" class="notice"><button v-if="!confirmDelete" type="button" class="btn" :disabled="busy || store.state.stale" @click="confirmDelete = true">Hapus tamu</button><div v-else><p>Hapus tamu ini secara permanen? RSVP, ucapan, dan sesi aksesnya juga akan terhapus.</p><div class="row"><button type="button" class="btn btn-primary" :disabled="busy || store.state.stale" @click="deleteGuest">Ya, hapus permanen</button><button type="button" class="btn" :disabled="busy" @click="confirmDelete = false">Batal</button></div></div></div>

    <h3>RSVP</h3>
    <div v-if="guest.rsvp" class="answer" :class="guest.rsvp.attendance"><p><b>{{ guest.rsvp.attendance === 'yes' ? `Hadir, ${guest.rsvp.guests} orang` : 'Tidak hadir' }}</b> · {{ guest.rsvp.filledByAdmin ? 'Diisi admin' : 'Diisi tamu' }}</p><small>{{ savedLabel(guest.rsvp.updatedAt) }}</small><blockquote v-if="guest.rsvp.message">{{ guest.rsvp.message }}</blockquote></div>
    <p v-else>Belum menjawab.</p>
    <button v-if="guest.active && !editingRsvp" type="button" class="btn" @click="answer = rsvpForm(guest); editingRsvp = true">{{ guest.rsvp ? 'Ubah RSVP' : 'Isi RSVP' }}</button>
    <form v-if="guest.active && editingRsvp" @submit.prevent="saveRsvp"><label>Kehadiran <select v-model="answer.attendance"><option value="yes">Hadir</option><option value="no">Tidak hadir</option></select></label><label v-if="answer.attendance === 'yes'">Jumlah orang <select v-model.number="answer.guests"><option v-for="n in guest.quota" :key="n" :value="n">{{ n }}</option></select></label><div class="row"><button class="btn btn-primary" :disabled="busy">Simpan RSVP</button><button type="button" class="btn btn-quiet" @click="editingRsvp = false; conflict = null">Batal</button></div></form>
    <div v-if="conflict" class="notice"><div class="compare"><div><h4>Jawaban terbaru</h4><p>{{ conflict.attendance === 'yes' ? `Hadir, ${conflict.guests} orang` : 'Tidak hadir' }}</p><p v-if="conflict.message">{{ conflict.message }}</p></div><div><h4>Isian saya</h4><p>{{ answer.attendance === 'yes' ? `Hadir, ${answer.guests} orang` : 'Tidak hadir' }}</p></div></div><div class="row"><button type="button" class="btn" @click="answer = rsvpForm({ ...guest, rsvp: conflict }); conflict = null">Pakai jawaban terbaru</button><button type="button" class="btn" :disabled="busy" @click="answer.revision = conflict.revision; saveRsvp()">Simpan isian saya</button></div></div>

    <h3>Pesan tautan</h3><p class="copy-text">{{ linkMessage(guest, origin) }}</p><button type="button" class="btn" @click="copy(linkMessage(guest, origin))">Salin pesan tautan</button>

    <h3>Kode akses</h3>
    <button v-if="!confirmCode" type="button" class="btn" :disabled="busy || store.state.stale || store.state.loading" @click="confirmCode = true">Buat kode baru</button>
    <div v-else class="notice"><p>Kode lama dan sesi tamu yang terbuka tidak akan berlaku lagi.</p><div class="row"><button type="button" class="btn btn-primary" :disabled="busy || store.state.stale || store.state.loading" @click="newCode">Ya, buat kode baru</button><button type="button" class="btn btn-quiet" @click="confirmCode = false">Batal</button></div></div>
    <template v-if="code"><p class="copy-text" style="white-space: pre-wrap">{{ invitationMessage(guest, origin, code) }}</p><div class="row"><button type="button" class="btn" @click="copy(invitationMessage(guest, origin, code))">Salin pesan undangan</button><button type="button" class="btn btn-quiet" @click="code = ''">Tutup kode</button></div></template>

    <h3>Data undangan</h3>
    <form @submit.prevent="saveGuest()"><label>Nama <input v-model="form.name" required maxlength="200"/></label><label>Kuota <select v-model.number="form.quota"><option v-for="n in 3" :key="n" :value="n">{{ n }} orang</option></select></label><label>Kelompok <select v-model="form.groupId"><option :value="null">Tanpa kelompok</option><option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><div v-if="duplicate" class="notice" role="alert"><p>Nama ini sudah dipakai undangan lain.</p><button type="button" class="btn" :disabled="busy" @click="saveGuest(true)">Tetap simpan</button></div><button class="btn btn-primary" :disabled="busy">Simpan perubahan</button></form>
  </SidePanel>
</template>
