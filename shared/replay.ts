import { CALL_LABEL, type CallKind, type Tone } from './types.ts'

/** One day of service, kept as plain moments so any second of it can be rebuilt. Times are UTC milliseconds. */
export interface ReplayVisit { id: string; tableIds: string[]; guests: number; from: number; to: number | null }
export interface ReplayOrder { visitId: string; number: number; created: number; accepted: number; due: number; ready: number | null; served: number | null }
export interface ReplayCall { visitId: string; tableId: string; kind: CallKind; from: number; to: number | null }
export interface ReplayDay { date: string; tz: string; from: number; to: number; visits: ReplayVisit[]; orders: ReplayOrder[]; calls: ReplayCall[]; payments: { at: number; amount: number }[] }
export interface Moment { tables: Record<string, { tone: Tone; sub: string; seated: number }>; guests: number; taken: number; sales: number; cooking: number }

const MIN = 60e3
/** What the hall looked like at one moment. */
export function momentAt(d: ReplayDay, t: number, seats: Record<string, number>): Moment {
  const tables: Moment['tables'] = {}, here = d.visits.filter(v => v.from <= t && (v.to ?? Infinity) > t)
  let cooking = 0
  for (const v of here) {
    const orders = d.orders.filter(o => o.visitId === v.id && o.created <= t), hot = orders.filter(o => o.accepted <= t && (o.ready ?? Infinity) > t), up = orders.some(o => o.ready !== null && o.ready <= t && (o.served ?? o.ready) > t)
    cooking += hot.length
    const call = d.calls.find(c => c.visitId === v.id && c.from <= t && (c.to ?? Infinity) > t)
    const tone: Tone = call ? (call.kind === 'bill' ? 'bill' : 'help') : hot.length || up ? 'cooking' : orders.length && orders.every(o => o.ready !== null && o.ready <= t) ? 'eating' : 'ordering'
    const late = hot.some(o => t > o.due + 5 * MIN)
    let left = v.guests
    for (const id of v.tableIds) {
      const n = Math.min(left, seats[id] ?? 0); left -= n
      tables[id] = { tone, sub: call ? CALL_LABEL[call.kind] : late ? 'Food late' : up ? 'Food ready' : '', seated: n }
    }
  }
  return { tables, guests: here.reduce((n, v) => n + v.guests, 0), taken: Object.keys(tables).length, sales: d.payments.reduce((n, p) => n + (p.at <= t ? p.amount : 0), 0), cooking }
}

export interface Slow { at: number; tableId: string; kind: 'food' | 'accept' | 'call'; what: string; minutes: number }
/** The longest waits of the day: food past its promised time, orders nobody answered, and calls left open. */
export function slowMoments(d: ReplayDay, max = 8): Slow[] {
  const out: (Slow & { score: number })[] = [], table = (vid: string) => d.visits.find(v => v.id === vid)?.tableIds[0]
  const push = (x: Slow, allowed: number) => { if (x.minutes > allowed) out.push({ ...x, score: x.minutes / allowed }) }
  for (const o of d.orders) {
    const t = table(o.visitId); if (!t) continue
    push({ at: o.due, tableId: t, kind: 'food', what: `Order ${o.number}`, minutes: Math.round(((o.ready ?? d.to) - o.due) / MIN) }, 5)
    push({ at: o.created, tableId: t, kind: 'accept', what: `Order ${o.number}`, minutes: Math.round((o.accepted - o.created) / MIN) }, 4)
  }
  for (const c of d.calls) push({ at: c.from, tableId: c.tableId, kind: 'call', what: CALL_LABEL[c.kind].toLowerCase(), minutes: Math.round(((c.to ?? d.to) - c.from) / MIN) }, 3)
  return out.sort((a, b) => b.score - a.score).slice(0, max).map(({ score: _, ...x }) => x).sort((a, b) => a.at - b.at)
}
/** Guests in the room across the day, for the chart on the timeline. */
export const crowd = (d: ReplayDay, steps: number) => Array.from({ length: steps }, (_, i) => { const t = d.from + ((i + 0.5) / steps) * (d.to - d.from); return d.visits.reduce((n, v) => n + (v.from <= t && (v.to ?? Infinity) > t ? v.guests : 0), 0) })
