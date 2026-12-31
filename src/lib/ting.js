export function playTing(delay = 0, AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext) {
  try {
    const context = new AudioContextClass()
    context.resume().catch(() => {})
    const notes = [1568, 2093].map((frequency, i) => {
      const at = context.currentTime + delay + i * 0.09
      const oscillator = context.createOscillator(), gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.2, at)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(at)
      oscillator.stop(at + 0.5)
      return oscillator
    })
    notes[1].onended = () => context.close().catch(() => {})
  } catch {
    // Bunyi hanya hiasan; notifikasi tetap tampil tanpanya.
  }
}
