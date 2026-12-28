<script setup>
import { ref, watch, nextTick, onMounted } from 'vue'
import { linkMessage, codeMessage, rsvpForm, savedLabel, createCodePanel } from '../lib/admin.js'

const origin = typeof window === 'undefined' ? '' : window.location.origin
const props = defineProps({ guest: { type: Object, required: true }, groups: { type: Array, required: true }, store: { type: Object, required: true } })
const emit = defineEmits(['close'])
const panel = ref(null), busy = ref(false), error = ref(''), duplicate = ref(false), confirmCode = ref(false), copyError = ref(''), editingRsvp = ref(false), conflict = ref(null)
const { code, replace: replaceCode } = createCodePanel(value => { props.store.state.codeBusy = value })
const form = ref({ name: props.guest.name, quota: props.guest.quota, groupId: props.guest.groupId })
const answer = ref(rsvpForm(props.guest))
watch(() => form.value.name, () => { duplicate.value = false })
onMounted(async () => { await nextTick(); panel.value?.focus() })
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
  <section ref="panel" class="detail" tabindex="-1" aria-label="Rincian tamu">
    <header><h2>Rincian tamu</h2><button type="button" :disabled="store.state.codeBusy" @click="emit('close')">Tutup</button></header>
    <h3>{{ guest.name }}</h3><p>{{ guest.active ? 'Aktif' : 'Nonaktif' }} · {{ guest.sent ? 'Terkirim' : 'Belum terkirim' }}</p>
    <p v-if="guest.rsvp?.guests > guest.quota" class="warning">Melebihi kuota</p>
    <form @submit.prevent="saveGuest()"><label>Nama <input v-model="form.name" required maxlength="200"/></label><label>Kuota <select v-model.number="form.quota"><option v-for="n in 3" :key="n" :value="n">{{ n }}</option></select></label><label>Kelompok <select v-model="form.groupId"><option :value="null">Tanpa kelompok</option><option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option></select></label><button class="primary-button" :disabled="busy">Simpan perubahan</button></form>
    <div v-if="duplicate" class="warning"><p>Nama ini sudah dipakai undangan lain.</p><button type="button" :disabled="busy" @click="saveGuest(true)">Tetap simpan</button></div>
    <p v-if="error" role="alert" class="warning">{{ error }}</p>
    <div class="actions"><button type="button" :disabled="busy" @click="toggle('active')">{{ guest.active ? 'Nonaktifkan' : 'Aktifkan' }}</button><button type="button" :disabled="busy" @click="toggle('sent')">{{ guest.sent ? 'Batalkan terkirim' : 'Tandai terkirim' }}</button></div>
    <h3>Pesan tautan</h3><p class="copy-text">{{ linkMessage(guest, origin) }}</p><button type="button" @click="copy(linkMessage(guest, origin))">Salin pesan tautan</button>
    <h3>Kode akses</h3><button v-if="!confirmCode" type="button" :disabled="busy || store.state.stale || store.state.loading" @click="confirmCode = true">Buat kode baru</button><div v-else><p>Kode lama dan sesi tamu yang terbuka tidak akan berlaku lagi.</p><button type="button" :disabled="busy || store.state.stale || store.state.loading" @click="newCode">Ya, buat kode baru</button><button type="button" @click="confirmCode = false">Batal</button></div>
    <div v-if="code"><p class="copy-text">{{ codeMessage(code) }}</p><button type="button" @click="copy(codeMessage(code))">Salin pesan kode</button><button type="button" @click="code = ''">Tutup kode</button></div><p v-if="copyError" role="alert">{{ copyError }}</p>
    <h3>RSVP</h3><template v-if="guest.rsvp"><p>{{ guest.rsvp.attendance === 'yes' ? `Hadir, ${guest.rsvp.guests} orang` : 'Tidak hadir' }} · {{ guest.rsvp.filledByAdmin ? 'Diisi admin' : 'Diisi tamu' }}</p><p>{{ savedLabel(guest.rsvp.updatedAt) }}</p><p v-if="guest.rsvp.message">{{ guest.rsvp.message }}</p></template><p v-else>Belum menjawab.</p>
    <button v-if="guest.active && !editingRsvp" type="button" @click="answer = rsvpForm(guest); editingRsvp = true">{{ guest.rsvp ? 'Ubah RSVP' : 'Isi RSVP' }}</button>
    <form v-if="guest.active && editingRsvp" @submit.prevent="saveRsvp"><label>Kehadiran <select v-model="answer.attendance"><option value="yes">Hadir</option><option value="no">Tidak hadir</option></select></label><label v-if="answer.attendance === 'yes'">Jumlah orang <select v-model.number="answer.guests"><option v-for="n in guest.quota" :key="n" :value="n">{{ n }}</option></select></label><button class="primary-button" :disabled="busy">Simpan RSVP</button><button type="button" @click="editingRsvp = false; conflict = null">Batal</button></form>
    <div v-if="conflict" class="warning"><h4>Jawaban terbaru</h4><p>{{ conflict.attendance === 'yes' ? `Hadir, ${conflict.guests} orang` : 'Tidak hadir' }} · {{ conflict.message }}</p><h4>Isian saya</h4><p>{{ answer.attendance === 'yes' ? `Hadir, ${answer.guests} orang` : 'Tidak hadir' }}</p><button type="button" @click="answer = rsvpForm({ ...guest, rsvp: conflict }); conflict = null">Pakai jawaban terbaru</button><button type="button" :disabled="busy" @click="answer.revision = conflict.revision; saveRsvp()">Simpan isian saya</button></div>
  </section>
</template>
<style scoped>
.detail { overflow-wrap: anywhere; min-width: 0; margin-top: 1rem; padding: 1rem; background: white; border: 1px solid #d3c9bd; border-radius: 12px; }
header, .actions { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem; }
form { display: grid; gap: .7rem; margin: 1rem 0; }
label { display: grid; gap: .3rem; }
input, select { padding: .6rem; min-width: 0; }
button { cursor: pointer; padding: .6rem; }
.copy-text { overflow-wrap: anywhere; user-select: text; }
.warning { color: #8b233a; }
</style>
