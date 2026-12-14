import type { Order, StaffState } from '../../shared/types.ts'
import { dayIn, timeIn } from '../../shared/time.ts'

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** Prints one small page without leaving the screen. Waits until the print window is done, so tickets come out in order. */
let last: Promise<unknown> = Promise.resolve()
export function printHtml(html: string) {
  const job = last.then(() => new Promise<void>(done => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.title = 'Print'
    let over = false
    const end = () => { if (over) return; over = true; setTimeout(() => { f.remove(); done() }, 400) }
    f.onload = () => { const w = f.contentWindow!; w.onafterprint = end; w.focus(); w.print(); setTimeout(end, 60e3) }
    f.srcdoc = `<!doctype html><meta charset="utf-8"><title>Print</title><body>${html}</body>`; document.body.append(f)
  }))
  last = job.catch(() => {}); return job
}

/** This screen's printer. Each screen remembers its own, so only the one next to the printer prints. */
export interface Printer { on: boolean; stations: string[]; width: '80' | '58'; copies: '1' | '2' }
const KEY = 'printer', DONE = 'printed'
const read = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? '{}') } } catch { return d } }
export const getPrinter = () => read<Printer>(KEY, { on: false, stations: [], width: '80', copies: '1' })
export const setPrinter = (p: Printer) => { try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* private window */ } }
/** Orders this screen printed already, so a reload does not print them again. */
export const printed = { has: (id: string) => id in read<Record<string, number>>(DONE, {}), add: (ids: string[]) => { const old = read<Record<string, number>>(DONE, {}), now = Date.now(); for (const id of ids) old[id] = now; try { localStorage.setItem(DONE, JSON.stringify(Object.fromEntries(Object.entries(old).filter(([, t]) => now - t < 2 * 86400e3)))) } catch { /* private window */ } } }

/** A kitchen ticket. Plain black text in big letters, because receipt printers have one colour. */
export function ticketHtml(s: StaffState, o: Order, place: string, p: Printer) {
  const tz = s.restaurant.settings.tz, a = s.visits.find(v => v.id === o.visitId)?.takeaway, items = o.items.filter(i => i.status !== 'cancelled' && (!p.stations.length || p.stations.includes(i.station))), at = o.acceptedAt ?? o.createdAt
  if (!items.length) return null
  const one = `<section><h1>${esc(place)}</h1><p><b>Order ${o.number}</b><span>${dayIn(at, tz) === dayIn(Date.now(), tz) ? '' : dayIn(at, tz) + ' '}${timeIn(at, tz)}</span></p>${a ? `<p><b>${a.delivery ? 'Delivery' : 'Takeaway'}</b><span>for ${timeIn(a.pickupAt, tz)}</span></p>` : ''}${[...new Set(items.map(i => i.station))].map(st => `<h2>${esc(st)}</h2><ul>${items.filter(i => i.station === st).map(i => `<li><b>${i.qty}</b><div>${esc(i.name)}${i.size ? `, ${esc(i.size)}` : ''}${i.note ? `<em>${esc(i.note)}</em>` : ''}</div></li>`).join('')}</ul>`).join('')}</section>`
  return `<style>@page{size:${p.width}mm auto;margin:3mm}*{margin:0;padding:0;box-sizing:border-box}body{width:${+p.width - 8}mm;font:600 ${p.width === '58' ? 13 : 15}px/1.3 system-ui,sans-serif;color:#000}section+section{break-before:page}h1{font-size:1.7em;line-height:1.1;padding-bottom:4px}p{display:flex;justify-content:space-between}h2{font-size:1em;border-top:2px dashed #000;margin-top:8px;padding-top:6px}ul{list-style:none}li{display:flex;gap:10px;font-size:1.25em;padding:5px 0}li b{min-width:1.2em}em{display:block;font-style:normal;font-weight:800;text-decoration:underline}</style>${one.repeat(+p.copies)}`
}
