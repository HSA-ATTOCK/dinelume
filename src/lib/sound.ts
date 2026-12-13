let ac: AudioContext | null = null
const KEY = 'sound'
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off' } catch { return true } }
export const setSound = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* private mode */ } }
/** Short two-note chimes. Browsers only allow sound after the first tap on the page. */
export function chime(kind: 'order' | 'call' | 'ready') {
  if (!soundOn()) return
  try {
    ac ??= new AudioContext()
    if (ac.state === 'suspended') void ac.resume()
    const notes = { order: [523, 784], call: [880, 660, 880], ready: [659, 988] }[kind]
    notes.forEach((f, i) => {
      const o = ac!.createOscillator(), g = ac!.createGain(), t = ac!.currentTime + i * 0.14
      o.type = 'triangle'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
      o.connect(g).connect(ac!.destination); o.start(t); o.stop(t + 0.55)
    })
  } catch { /* no audio on this device */ }
}
