<script setup>
import { onMounted, ref } from 'vue'
import { createInvitationStore } from '../lib/invitation-store.js'
import { ArrowRight, LockKeyhole } from 'lucide-vue-next'
import HomeView from './HomeView.vue'

const invite = new URLSearchParams(location.search).get('invite') || ''
const hasLink = /^[a-f0-9]{32}$/.test(invite)
const fragmentCode = new URLSearchParams(location.hash.slice(1)).get('code') || ''
const code = ref(/^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){2}$/i.test(fragmentCode) ? fragmentCode : '')
if (location.hash) history.replaceState(null, '', location.pathname + location.search)
const store = createInvitationStore({ fetch: (...args) => fetch(...args), invite })
const busy = ref(hasLink)
const error = ref('')

const loadInvitation = store.load

onMounted(async () => {
  if (!hasLink) return
  try {
    await loadInvitation()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
})

async function unlock() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const response = await fetch('/api/invitation?route=unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invite, code: code.value })
    })
    if (!response.ok) {
      const result = await response.json().catch(() => ({}))
      throw new Error(result.error || 'Undangan belum bisa dibuka. Silakan coba lagi.')
    }
    code.value = ''
    if (!await loadInvitation()) throw new Error('Sesi belum bisa dimulai. Coba buka di browser perangkatmu.')
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <HomeView v-if="store.state.invitation" :save="store.saveRsvp" :guest="store.state.invitation.guest" :details="store.state.invitation.details" @refresh="store.refresh"/>
  <main v-else class="invitation-gate">
    <section class="gate-card" aria-labelledby="gate-title">
      <span class="gate-icon"><LockKeyhole :size="23"/></span>
      <p>Ihsan &amp; Syifa</p>
      <h1 id="gate-title">Undangan pribadi</h1>
      <template v-if="hasLink">
        <p>Periksa atau masukkan kode akses yang dikirim melalui WhatsApp.</p>
        <form @submit.prevent="unlock">
          <label for="access-code">Kode akses</label>
          <input id="access-code" v-model="code" required maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX"/>
          <p v-if="error" class="gate-error" role="alert">{{ error }}</p>
          <button class="primary-button" :disabled="busy">{{ busy ? 'Memeriksa akses…' : 'Buka undangan' }} <ArrowRight :size="17"/></button>
        </form>
      </template>
      <p v-else>Buka tautan khusus yang kamu terima dari pengundang melalui WhatsApp.</p>
    </section>
  </main>
</template>

<style scoped>
.invitation-gate {
  min-height: 100svh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 24px;
  background-image:
    radial-gradient(#63263813 .65px, transparent .65px),
    radial-gradient(ellipse at 10% 0%, #53572d20, transparent 62%),
    radial-gradient(ellipse at 100% 100%, #63263826, transparent 65%);
  background-size: 5px 5px, 100% 100%, 100% 100%;
}
.gate-card {
  width: min(100%, 420px);
  padding: clamp(24px, 6vw, 42px);
  background: var(--paper);
  border: 1px solid var(--paper-line);
  border-top: 4px solid var(--burgundy);
  border-radius: 22px;
  box-shadow: 0 16px 50px #38251f1c;
}
.gate-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  background: var(--olive-wash);
  color: var(--olive);
  border-radius: 50%;
  margin-bottom: 18px;
}
.gate-card h1 { font-size: clamp(34px, 8vw, 44px); letter-spacing: -1.5px; margin: 8px 0 14px; }
.gate-card p { font-size: 14px; line-height: 1.55; color: var(--muted-ink); }
.gate-card form { display: grid; gap: 10px; margin-top: 24px; }
.gate-card label { font-size: 13px; font-weight: 600; }
.gate-card input {
  min-width: 0;
  padding: 12px;
  border: 1px solid #a29c70;
  border-radius: 8px;
  background: var(--ivory);
  color: var(--espresso);
  text-transform: uppercase;
  letter-spacing: 1px;
}
.gate-card .primary-button { justify-content: space-between; font-size: 13px; }
.gate-card .gate-error { color: var(--burgundy); font-size: 13px; }
</style>
