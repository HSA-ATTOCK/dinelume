/** Speech in and out, from what the browser brings along. Where a browser has neither, the buttons for it stay away. */
interface Heard { transcript: string; confidence: number }
interface Rec { lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number; start(): void; abort(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<Heard> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const R = typeof window === 'undefined' ? undefined : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) as { new (): Rec } | undefined
export const canListen = !!R, canSpeak = typeof speechSynthesis !== 'undefined'
const LOCALE: Record<string, string> = { ar: 'ar-SA', ur: 'ur-PK', hi: 'hi-IN', fr: 'fr-FR', es: 'es-ES' }
export const localeOf = (lang: string) => LOCALE[lang] ?? (navigator.language.startsWith('en') ? navigator.language : 'en-US')

/** Listens until `stop` is called. With `keep` it goes on after every pause, the way a kitchen needs it. */
export function listen(o: { locale: string; keep?: boolean; onText: (text: string, final: boolean) => void; onEnd: (why: 'blocked' | 'silent' | null) => void }): () => void {
  const r = new R!(); let dead = false, why: 'blocked' | 'silent' | null = null
  r.lang = o.locale; r.continuous = !!o.keep; r.interimResults = !o.keep; r.maxAlternatives = 1
  r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) o.onText(e.results[i][0].transcript.trim(), e.results[i].isFinal) }
  r.onerror = e => { if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { why = 'blocked'; dead = true } else if (e.error === 'no-speech') why = 'silent' }
  // Browsers stop by themselves after a while.
  r.onend = () => { if (o.keep && !dead) setTimeout(() => { if (!dead) try { r.start() } catch { /* it is running already */ } }, 250); else o.onEnd(why) }
  r.start()
  return () => { dead = true; r.abort() }
}
/** Says a text aloud and finishes when it has been said. */
export function speak(text: string, locale = 'en-US'): Promise<void> {
  return new Promise(done => {
    if (!canSpeak) return done()
    const u = new SpeechSynthesisUtterance(text), end = () => { clearTimeout(t); done() }, t = setTimeout(done, 3000 + text.length * 120)
    u.lang = locale; u.rate = 0.96; u.onend = end; u.onerror = end; speechSynthesis.speak(u)
  })
}
