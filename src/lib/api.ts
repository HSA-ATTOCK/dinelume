import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiError extends Error { constructor(public status: number, m: string) { super(m) } }
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api' + path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch { throw new ApiError(0, 'No connection. Check the WiFi and try again.') }
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, j.error ?? 'Something went wrong. Try again.')
  return j
}

/** Server clock offset, so timers agree on every device. */
let offset = 0
export const now = () => Date.now() + offset
export function useNow(every = 1000) {
  const [t, set] = useState(now)
  useEffect(() => { const i = setInterval(() => set(now()), every); return () => clearInterval(i) }, [every])
  return t
}

export function useLive<T extends { now: number; refreshAt?: number }, M>(base: string, onKind?: (kind: string) => void) {
  const [state, setState] = useState<T | null>(null), [menu, setMenu] = useState<M | null>(null)
  const [error, setError] = useState<ApiError | null>(null), [online, setOnline] = useState(true)
  const cb = useRef(onKind); cb.current = onKind
  const seq = useRef(0)
  const refresh = useCallback(async () => {
    const mine = ++seq.current
    try { const s = await api<T>(base + '/state'); if (mine === seq.current) { offset = s.now - Date.now(); setState(s); setError(null) } }
    catch (e) { if ((e as ApiError).status) setError(e as ApiError); else setOnline(false) }
  }, [base])
  const loadMenu = useCallback(() => api<M>(base + '/menu').then(setMenu, () => {}), [base])
  // Prices change by themselves when a happy hour starts or ends.
  const at = state?.refreshAt
  useEffect(() => { if (!at) return; const t = setTimeout(refresh, Math.max(1000, at - now() + 400)); return () => clearTimeout(t) }, [at, state, refresh])
  useEffect(() => {
    let es: EventSource, timer = 0, lost = 0, dead = false
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(refresh, 40) }
    const open = () => {
      if (dead) return
      es = new EventSource('/api' + base + '/live')
      // Some servers answer and hang up, and the browser asks again. Only a longer silence means the connection is gone.
      const back = () => { clearTimeout(lost); lost = 0; setOnline(true) }
      es.onopen = back
      es.onmessage = e => {
        back()
        if (e.data === 'moved') { es.close(); setTimeout(open, 200) }
        if (e.data === 'menu' || e.data === 'hello') loadMenu()
        soon()
        if (e.data !== 'hello') cb.current?.(e.data)
      }
      es.onerror = () => { lost ||= window.setTimeout(() => setOnline(false), 6000); if (es.readyState === 2) { refresh(); setTimeout(open, 4000) } }
    }
    open(); refresh(); loadMenu()
    const wake = () => { if (!document.hidden) soon() }
    document.addEventListener('visibilitychange', wake)
    return () => { dead = true; es.close(); clearTimeout(timer); clearTimeout(lost); document.removeEventListener('visibilitychange', wake) }
  }, [base, refresh, loadMenu])
  return { state, menu, error, online, refresh }
}
