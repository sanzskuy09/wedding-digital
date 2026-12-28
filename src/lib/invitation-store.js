import { reactive } from 'vue'

export function createInvitationStore({ fetch, invite }) {
  const state = reactive({ invitation: null })
  let sequence = 0
  async function requestDetails(reportError = false) {
    const current = ++sequence
    try {
      const response = await fetch(`/api/invitation?route=details&invite=${encodeURIComponent(invite)}`)
      if (current !== sequence) return false
      if (response.status === 401) { state.invitation = null; return false }
      if (!response.ok) throw new Error('Undangan belum bisa dimuat. Silakan coba lagi.')
      const value = await response.json()
      if (current !== sequence) return false
      state.invitation = value
      return true
    } catch {
      if (current === sequence && reportError) throw new Error('Undangan belum bisa dimuat. Silakan coba lagi.')
      return false
    }
  }
  async function saveRsvp(form) {
    try {
      const response = await fetch('/api/invitation?route=rsvp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invite, ...form }) })
      const result = await response.json().catch(() => ({}))
      if (response.status === 401) { sequence++; state.invitation = null; return { ok: false, error: result.error } }
      if (response.ok) {
        sequence++
        if (state.invitation) state.invitation.guest.rsvp = { attendance: form.attendance, guests: form.attendance === 'no' ? 0 : form.guests, message: form.message.trim() }
        await requestDetails()
        return { ok: true }
      }
      if (result.code === 'rsvp_closed') {
        sequence++
        if (state.invitation) state.invitation.guest.rsvpClosed = true
        await requestDetails()
        return { ok: false, error: '', closed: true }
      }
      return { ok: false, error: result.error || 'Mohon coba kembali. Konfirmasi belum tersimpan.' }
    } catch { return { ok: false, error: 'Koneksi terputus. Silakan coba lagi.' } }
  }
  return { state, load: () => requestDetails(true), refresh: () => requestDetails(), saveRsvp }
}
