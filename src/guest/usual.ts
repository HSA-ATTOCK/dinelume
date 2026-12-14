import type { Dish, Menu } from '../../shared/types.ts'

/** What this phone ordered here last time. It stays on the phone, so it needs no account. */
export interface Line { dishId: string; size: string | null; qty: number; note: string }
interface Kept { visit: string; lines: Line[] }
export const read = <T,>(k: string, empty: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') ?? empty } catch { return empty } }
export const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }

const only = (l: Line): Line => ({ dishId: l.dishId, size: l.size, qty: l.qty, note: l.note })
/** Every round of one visit counts together. The next visit starts afresh. */
export function keepUsual(slug: string, visit: string, lines: Line[]) {
  if (!lines.length) return
  const k = read<Kept | null>('usual:' + slug, null), all = k?.visit === visit ? [...k.lines] : []
  for (const l of lines) { const i = all.findIndex(x => x.dishId === l.dishId && x.size === l.size && x.note === l.note); if (i < 0) all.push(only(l)); else all[i] = { ...all[i], qty: all[i].qty + l.qty } }
  write('usual:' + slug, { visit, lines: all.slice(0, 20) })
}
/** The last order that can still be made today. Nothing while the guest is still on that same visit. */
export function usualOf(slug: string, visit: string, menu: Menu): { dish: Dish; size: string | null; qty: number; note: string }[] {
  const k = read<Kept | null>('usual:' + slug, null)
  if (!k?.lines || k.visit === visit) return []
  return k.lines.flatMap(l => {
    const dish = menu.dishes.find(d => d.id === l.dishId && !d.soldOut)
    return dish && (dish.sizes.length ? dish.sizes.some(z => z.name === l.size) : !l.size) ? [{ dish, size: l.size, qty: l.qty, note: l.note }] : []
  })
}
