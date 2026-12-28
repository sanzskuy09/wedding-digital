<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { Send, Heart, LockKeyhole, ShieldCheck } from 'lucide-vue-next'
import { closesAt, deadlineLabel } from '../lib/rsvp-deadline.js'

const props = defineProps({ guest: { type: Object, required: true }, save: { type: Function, required: true } })
const emit = defineEmits(['refresh', 'saved'])
const guestName = computed(() => props.guest.name)
const guestQuota = computed(() => props.guest.quota)
const form = ref({ attendance: props.guest.rsvp?.attendance || 'yes', guests: Math.min(props.guest.rsvp?.guests || 1, guestQuota.value), message: props.guest.rsvp?.message || '', website: '' })
const editing = ref(!props.guest.rsvp)
const submitting = ref(false), error = ref('')
watch(guestQuota, quota => { form.value.guests = Math.min(form.value.guests, quota) })
function edit() {
  const rsvp = props.guest.rsvp
  form.value = { attendance: rsvp?.attendance || 'yes', guests: Math.min(rsvp?.guests || 1, guestQuota.value), message: rsvp?.message || '', website: '' }
  editing.value = true
}
async function submit() {
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    const result = await props.save(form.value)
    if (result.ok) { editing.value = false; emit('saved') }
    else error.value = result.error || ''
  } catch { error.value = 'Koneksi terputus. Silakan coba lagi.' }
  finally { submitting.value = false }
}
let interval, checkedDeadline
function visibility() { if (document.visibilityState === 'visible') emit('refresh') }
onMounted(() => {
  document.addEventListener('visibilitychange', visibility)
  interval = setInterval(() => {
    const deadline = props.guest.rsvpDeadline
    if (deadline && deadline !== checkedDeadline && Date.now() >= closesAt(deadline)) { checkedDeadline = deadline; emit('refresh') }
  }, 1000)
})
onBeforeUnmount(() => { document.removeEventListener('visibilitychange', visibility); clearInterval(interval) })
</script>
<template>
  <div class="rsvp-card">
    <div class="card-eyebrow"><Send :size="13"/> YOU'RE ON OUR GUEST LIST</div>
    <h2>Sampai jumpa di sana?</h2>
    <p v-if="guest.rsvpDeadline">Konfirmasi paling lambat {{ deadlineLabel(guest.rsvpDeadline) }}.</p>
    <template v-if="guest.rsvpClosed">
      <div v-if="guest.rsvp" class="rsvp-success" role="status">
        <ShieldCheck :size="37"/><h3>Pesanmu sudah sampai!</h3><p>{{ guestName }} · {{ guest.rsvp.attendance === 'yes' ? `Hadir, ${guest.rsvp.guests} orang` : 'Belum bisa hadir' }}</p><p v-if="guest.rsvp.message">{{ guest.rsvp.message }}</p>
      </div>
      <p v-else>RSVP sudah ditutup.</p>
    </template>
    <div v-else-if="!editing && guest.rsvp" class="rsvp-success" role="status">
      <ShieldCheck :size="37"/><h3>Pesanmu sudah sampai!</h3><p>Terima kasih, {{ guestName }}.<br>{{ guest.rsvp.attendance === 'yes' ? `Hadir, ${guest.rsvp.guests} orang` : 'Belum bisa hadir' }}</p><p v-if="guest.rsvp.message">{{ guest.rsvp.message }}</p><button type="button" class="primary-button" @click="edit">Ubah konfirmasi</button>
    </div>
    <form v-else @submit.prevent="submit">
      <label>Nama lengkap<input :value="guestName" readonly/></label>
      <fieldset><legend>Apakah kamu akan hadir?</legend><label class="choice" :class="{ selected: form.attendance === 'yes' }"><input v-model="form.attendance" type="radio" value="yes"/>InsyaAllah, hadir <Heart :size="13"/></label><label class="choice" :class="{ selected: form.attendance === 'no' }"><input v-model="form.attendance" type="radio" value="no"/>Belum bisa hadir</label></fieldset>
      <label v-if="form.attendance === 'yes'">Jumlah tamu<select v-model.number="form.guests"><option v-for="n in guestQuota" :key="n" :value="n">{{ n }} orang{{ n === 1 ? ' · saya sendiri' : '' }}</option></select><small class="rsvp-quota">Kuota undangan {{ guestQuota }} orang, termasuk penerima.</small></label>
      <label>Doa &amp; ucapan <span class="optional">(opsional)</span><textarea v-model="form.message" maxlength="1000" rows="3" placeholder="Titipkan doa baik untuk kami…"></textarea></label><input v-model="form.website" class="honeypot" tabindex="-1" autocomplete="off" aria-hidden="true"/>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p><button class="primary-button" :disabled="submitting">{{ submitting ? 'Mengirim…' : 'Kirim konfirmasi' }}<Send :size="16"/></button><small class="privacy-note"><LockKeyhole :size="10"/> Nama &amp; ucapanmu hanya terlihat oleh pasangan.</small>
    </form>
  </div>
</template>
<style scoped>
.rsvp-card { overflow-wrap: anywhere; min-width: 0; }
.rsvp-quota { display: block; margin-top: 7px; }
.rsvp-success .primary-button { margin-top: 18px; }
</style>
