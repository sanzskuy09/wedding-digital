<script setup>
import { computed, ref } from 'vue'
import SidePanel from './SidePanel.vue'
import { codeMessage, linkMessage } from '../lib/admin.js'
import { readGuestFile, toCsv } from '../lib/guest-file.js'

const props = defineProps({ store: { type: Object, required: true } })
const emit = defineEmits(['close'])
const guests = ref([]), errors = ref([]), error = ref(''), busy = ref(false), started = ref(false), downloaded = ref(false), confirmClose = ref(false)
const labels = { saved: 'Tersimpan', duplicate: 'Nama sudah ada', no_code: 'Tersimpan tanpa kode' }
const withStatus = status => guests.value.filter(guest => guest.status === status)
const saved = computed(() => withStatus('saved')), duplicates = computed(() => withStatus('duplicate')), pending = computed(() => withStatus('')), noCode = computed(() => withStatus('no_code'))

async function choose(event) {
  const file = event.target.files[0]
  if (!file) return
  guests.value = []; errors.value = []; error.value = ''
  try { ({ guests: guests.value, errors: errors.value } = await readGuestFile(file)) } catch (reason) { error.value = reason.message }
}
async function run(allowDuplicate = false) {
  if (busy.value) return
  busy.value = true; started.value = true; downloaded.value = false; confirmClose.value = false; error.value = ''
  try {
    const result = await props.store.importGuests(guests.value, allowDuplicate)
    if (!result.ok) error.value = `${result.error || 'Data belum bisa diproses.'} Tamu yang belum tersimpan bisa dilanjutkan.`
  } finally { busy.value = false }
}
function download(name, rows) {
  // Excel memakai titik koma pada bahasa yang menulis desimal dengan koma.
  const url = URL.createObjectURL(new Blob([toCsv(rows, (1.5).toLocaleString().includes(',') ? ';' : ',')], { type: 'text/csv' }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function downloadCodes() {
  download('kode-undangan.csv', [['Nama', 'Pesan tautan', 'Pesan kode'], ...saved.value.map(guest => [guest.name, linkMessage(guest, window.location.origin), codeMessage(guest.code)])])
  downloaded.value = true
}
function close() { if (saved.value.length && !downloaded.value) confirmClose.value = true; else emit('close') }
</script>
<template>
  <SidePanel title="Impor tamu" :locked="busy" :keep-on-escape="started" @close="close">
    <div v-if="confirmClose" role="alert" class="notice pinned"><p>Kode akses belum diunduh dan tidak bisa ditampilkan lagi setelah panel ditutup.</p><div class="row"><button type="button" class="btn btn-primary" @click="downloadCodes(); confirmClose = false">Unduh tautan dan kode</button><button type="button" class="btn" @click="emit('close')">Tutup tanpa mengunduh</button></div></div>
    <template v-if="!started">
      <p>Pilih berkas Excel (.xlsx) atau CSV dengan judul kolom <b>Nama</b>, <b>Kuota</b>, dan <b>Kelompok</b>. Kuota kosong dihitung 1 orang. Kelompok boleh kosong, dan kelompok yang belum ada akan dibuat.</p>
      <button type="button" class="btn" @click="download('contoh-tamu.csv', [['Nama', 'Kuota', 'Kelompok'], ['Budi Contoh', 2, 'Keluarga'], ['Citra Contoh', 1, 'Teman']])">Unduh berkas contoh</button>
      <form @submit.prevent><label>Berkas tamu <input type="file" accept=".xlsx,.csv" @click="$event.target.value = ''; guests = []; errors = []" @change="choose"/></label></form>
    </template>
    <p v-if="error" role="alert" class="notice">{{ error }}</p>
    <div v-if="errors.length" role="alert" class="notice"><p>Perbaiki berkas ini, lalu pilih lagi. Belum ada tamu yang disimpan.</p><ul><li v-for="message in errors" :key="message">{{ message }}</li></ul></div>
    <template v-else-if="guests.length">
      <h3 aria-live="polite">{{ busy ? `Menyimpan… ${guests.length - pending.length} dari ${guests.length}` : started ? `${saved.length + noCode.length} dari ${guests.length} tamu tersimpan` : `${guests.length} tamu siap diimpor` }}</h3>
      <p v-if="saved.length && !busy" class="notice">Kode akses hanya tersedia sekarang. Unduh sebelum menutup panel, dan jangan bagikan berkasnya.</p>
      <p v-if="noCode.length && !busy" class="notice">Koneksi sempat terputus, jadi kode {{ noCode.length }} tamu tidak diketahui. Buat kode baru dari rincian tamu.</p>
      <div class="row">
        <button v-if="saved.length" type="button" class="btn btn-primary" :disabled="busy" @click="downloadCodes">Unduh tautan dan kode</button>
        <button v-if="pending.length" type="button" class="btn btn-primary" :disabled="busy" @click="run()">{{ started ? 'Lanjutkan impor' : 'Impor tamu' }}</button>
        <button v-if="duplicates.length && !pending.length" type="button" class="btn" :disabled="busy" @click="run(true)">Tetap tambahkan {{ duplicates.length }} nama yang sama</button>
      </div>
      <ul class="import-list"><li v-for="guest in guests" :key="guest.id"><span class="who"><b>{{ guest.name }}</b><small>{{ guest.group || 'Tanpa kelompok' }} · Kuota {{ guest.quota }}</small></span><span v-if="guest.status" class="tag" :class="{ sent: guest.status === 'saved' }">{{ labels[guest.status] }}</span></li></ul>
    </template>
  </SidePanel>
</template>
