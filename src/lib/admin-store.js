import { reactive } from 'vue'

const emptyFilters = () => ({ name: '', rsvp: '', group: '', sent: '', active: '' })
export function createAdminStore({ fetch }) {
  const state = reactive({ view: 'loading', data: null, loading: false, codeBusy: false, loadError: '', stale: false, staleMessage: '', message: '', filters: emptyFilters() })
  let sequence = 0, sessionGeneration = 0
  function clearFilters() { Object.assign(state.filters, emptyFilters()) }
  function endSession(message = '') {
    sequence++
    sessionGeneration++
    state.data = null
    state.view = 'login'
    state.loading = false
    state.loadError = ''
    state.stale = false
    state.message = message
    clearFilters()
  }
  async function request(route, body) {
    try {
      const signal = AbortSignal.timeout(20000)
      const options = body === undefined ? { signal } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }
      const operation = (async () => {
        const res = await fetch(`/api/admin?route=${encodeURIComponent(route)}`, options)
        return { res, data: await res.json() }
      })()
      const { res, data } = await Promise.race([
        operation,
        new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      ])
      return { ok: res.ok, status: res.status, data, code: data.code, error: data.error, lost: res.status === 503 }
    } catch { return { ok: false, lost: true, error: 'Koneksi terputus. Silakan coba lagi.' } }
  }
  async function load(staleMessage = 'Daftar belum terbaru.') {
    const current = ++sequence
    state.loading = true
    const result = await request('dashboard')
    if (current !== sequence) return false
    state.loading = false
    if (result.status === 401 && result.code === 'unauthenticated') { endSession(result.error); return false }
    if (!result.ok) {
      if (state.data) { state.stale = true; state.staleMessage = staleMessage }
      else { state.view = 'loading'; state.loadError = result.error || 'Data belum bisa dimuat. Silakan coba lagi.' }
      return false
    }
    state.data = result.data
    state.view = 'dashboard'
    state.stale = false
    state.loadError = ''
    return true
  }
  async function act(route, body) {
    const generation = sessionGeneration
    const result = await request(route, body)
    if (generation !== sessionGeneration) return { ok: false, error: 'Sesi berakhir. Masuk lagi.' }
    if (result.status === 401 && result.code === 'unauthenticated') { endSession(result.error); return result }
    if (result.ok || result.lost || result.code === 'code_conflict' || result.code === 'guest_exists') result.reloaded = load(result.ok ? 'Tersimpan, tetapi daftar belum terbaru.' : 'Daftar belum terbaru.')
    return result
  }
  async function login(password) {
    const result = await request('login', { password })
    if (!result.ok) { state.view = 'login'; state.message = result.error || 'Data belum bisa diproses. Silakan coba lagi.'; return result }
    state.message = ''
    await load()
    return result
  }
  async function logout() {
    const result = await request('logout', {})
    if (result.ok || result.status === 401) endSession()
    else state.message = 'Keluar gagal. Silakan coba lagi.'
    return result
  }
  async function createGuest(form) {
    const result = await act('guest-create', form)
    if (result.lost || result.code === 'guest_exists') {
      const loaded = await result.reloaded
      result.existing = loaded ? state.data?.guests.find(g => g.id === form.id) : undefined
    }
    return result
  }
  return { state, load, login, logout, clearFilters, act, createGuest }
}
