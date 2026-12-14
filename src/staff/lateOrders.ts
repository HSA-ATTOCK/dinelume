import { useSyncExternalStore } from 'react'
import { api, ApiError } from '../lib/api.ts'
import { keep, kept } from '../lib/keep.ts'

export interface Line { dishId: string; name: string; size: string | null; qty: number; note: string }
/** An order taken by the staff. It stays on this device until the server has it. The ref stops the server from taking it twice. */
export interface Late { ref: string; rid: string; tableId: string; table: string; visitId: string | null; guests: number; items: Line[]; at: number; /** Why the server said no. */ no?: string }
const KEY = 'outbox', subs = new Set<() => void>(), busy = new Set<string>()
let list: Late[] = kept<Late[]>(KEY) ?? []
const set = (f: (l: Late[]) => Late[]) => { list = f(list); keep(KEY, list.length ? list : null); subs.forEach(x => x()) }
addEventListener('storage', e => { if (e.key === KEY) { list = kept<Late[]>(KEY) ?? []; subs.forEach(x => x()) } })
export const useOutbox = (rid: string) => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => list).filter(x => x.rid === rid)
export const drop = (ref: string) => set(l => l.filter(x => x.ref !== ref))
export const again = (ref: string) => set(l => l.map(x => x.ref === ref ? { ...x, no: undefined } : x))

const post = (x: Late) => api<{ missing: string[] }>('/staff/late-order', { ref: x.ref, tableId: x.tableId, visitId: x.visitId, guests: x.guests, items: x.items.map(i => ({ dishId: i.dishId, size: i.size, qty: i.qty, note: i.note })) }, 12e3)
/** No connection, a busy server or a login that ran out are all worth another try later. */
const later = (e: unknown) => !(e instanceof ApiError) || [0, 401, 408, 429].includes(e.status) || e.status >= 500

/** Sends an order now, or keeps it for later when there is no connection. */
export async function place(x: Omit<Late, 'ref' | 'at'>): Promise<{ kept: boolean; missing: string[] }> {
  const o: Late = { ...x, ref: crypto.randomUUID(), at: Date.now() }
  busy.add(o.ref); set(l => [...l, o])
  try { const r = await post(o); drop(o.ref); return { kept: false, missing: r.missing } }
  catch (e) { if (later(e)) return { kept: true, missing: [] }; drop(o.ref); throw e }
  finally { busy.delete(o.ref) }
}
/** Sends what is waiting, in the order it was taken. Returns how many went out and which dishes had sold out by then. */
export async function flush(rid: string) {
  let sent = 0; const missing: string[] = []
  for (const x of list.filter(x => x.rid === rid && !x.no)) {
    if (busy.has(x.ref)) continue
    busy.add(x.ref)
    try { const r = await post(x); drop(x.ref); sent++; missing.push(...r.missing.map(m => `${m} (table ${x.table})`)) }
    catch (e) { if (later(e)) break; set(l => l.map(y => y.ref === x.ref ? { ...y, no: (e as Error).message } : y)) }
    finally { busy.delete(x.ref) }
  }
  return { sent, missing }
}
