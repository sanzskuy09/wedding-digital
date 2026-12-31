import { ref } from 'vue'

export function linkMessage(guest, origin) {
  return `Assalamu'alaikum, ${guest.name}. Dengan bahagia kami mengundang Anda ke pernikahan Ihsan & Syifa. Buka undangannya di: ${origin}/?invite=${guest.link}. Kode aksesnya kami kirim di pesan berikutnya.`
}
export function codeMessage(accessCode) { return `Kode akses undangan: ${accessCode}` }
export function invitationMessage(guest, origin, accessCode) {
  return `Assalamu'alaikum, ${guest.name}. Dengan bahagia kami mengundang Anda ke pernikahan Ihsan & Syifa.\n\nBuka undangan: ${origin}/?invite=${guest.link}#code=${encodeURIComponent(accessCode)}\n\nKode akses: ${accessCode}\nKode terisi otomatis saat tautan dibuka.`
}
export function filterGuests(guests, filters) {
  return guests.filter(g => (!filters.name || g.name.toLocaleLowerCase('id').includes(filters.name.toLocaleLowerCase('id'))) &&
    (!filters.rsvp || (g.rsvp?.attendance || 'none') === filters.rsvp) &&
    (!filters.group || (g.groupId || 'none') === filters.group) &&
    (!filters.sent || (g.sent ? 'yes' : 'no') === filters.sent) &&
    (!filters.active || (g.active ? 'yes' : 'no') === filters.active))
}
export function savedLabel(updatedAt) {
  return updatedAt ? `${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(updatedAt))} WIB` : 'Belum tercatat'
}
export function rsvpForm(guest) {
  return { attendance: guest.rsvp?.attendance || 'yes', guests: Math.min(guest.rsvp?.guests || 1, guest.quota), revision: guest.rsvp?.revision ?? null }
}

export function createCodePanel(onBusy = () => {}) {
  const code = ref(''), busy = ref(false)
  async function replace(action) {
    if (busy.value) return null
    code.value = ''
    busy.value = true; onBusy(true)
    try {
      const result = await action()
      if (result?.ok) code.value = result.data.accessCode
      return result
    } finally { busy.value = false; onBusy(false) }
  }
  return { code, busy, replace }
}
