import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CALL_LABEL, METHOD_LABEL, TONE_LABEL, type StaffState, type Tone, type Visit } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { mmss, timeIn } from '../../shared/time.ts'
import { Hall, type TableLook } from '../hall/Hall.tsx'
import { Plan2D } from '../hall/Plan2D.tsx'
import { api, useNow } from '../lib/api.ts'
import { Button, Empty, Segments, Sheet, useAct, usePageTitle } from '../lib/ui.tsx'
import { useStaff } from './Staff.tsx'
import { Waiting } from './Waiting.tsx'
import { TablePanel } from './TablePanel.tsx'

export const tableName = (s: StaffState, ids: string[]) => ids.map(i => s.plan.tables.find(t => t.id === i)?.label ?? '?').join(' + ')
/** What to call an order's place: its table, or the name on a takeaway. */
export const placeName = (s: StaffState, o: { visitId: string; tables: string[] }) => { const a = s.visits.find(v => v.id === o.visitId)?.takeaway; return a ? `${a.delivery ? 'Delivery' : 'Takeaway'}, ${a.name}` : `Table ${tableName(s, o.tables)}` }
export function useLooks(s: StaffState): Record<string, TableLook> {
  return useMemo(() => Object.fromEntries(s.tables.map(t => {
    const v = s.visits.find(v => v.id === t.visitId), call = s.calls.find(c => c.visitId === t.visitId && c.kind !== 'bill'), ready = v?.orders.some(o => o.items.some(i => i.status === 'ready'))
    const sub = t.tone === 'help' && call ? CALL_LABEL[call.kind] : t.tone === 'free' ? '' : t.tone === 'booked' && t.nextBooking ? timeIn(t.nextBooking.startsAt, s.restaurant.settings.tz) : ready && t.tone === 'cooking' ? 'Food ready' : TONE_LABEL[t.tone]
    return [t.id, { tone: t.tone, sub, seated: t.seated, people: v?.diners.map(d => d.color) }]
  })), [s])
}
export type Picking = { kind: 'move' | 'merge'; visit: Visit } | null
const useWide = () => { const q = '(min-width: 1000px)', [w, set] = useState(matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []); return w }

export default function Floor() {
  usePageTitle('Floor')
  const { s } = useStaff(), looks = useLooks(s), wide = useWide(), { act } = useAct()
  const [sel, setSel] = useState<string | null>(null), [pick, setPick] = useState<Picking>(null), [view, setView] = useState<'3d' | 'top' | 'plan'>('3d')
  const choose = (id: string) => {
    if (!pick) return setSel(sel === id && wide ? null : id)
    if (pick.visit.tableIds.includes(id)) return setPick(null)
    void act(() => api(`/staff/visit/${pick.visit.id}/${pick.kind}`, { tableId: id }), pick.kind === 'move' ? 'Table moved' : 'Tables merged').then(ok => { if (ok) { setPick(null); setSel(id) } })
  }
  const shown = pick ? Object.fromEntries(Object.entries(looks).map(([id, l]) => [id, { ...l, dim: pick.visit.tableIds.includes(id) || (pick.kind === 'move' && l.tone !== 'free' && l.tone !== 'booked') }])) : looks
  const counts = (['free', 'booked', 'ordering', 'cooking', 'eating', 'help', 'bill'] as Tone[]).map(t => [t, s.tables.filter(x => x.tone === t).length] as const).filter(([, n]) => n)
  const panel = sel && <TablePanel key={sel} id={sel} onClose={() => setSel(null)} onPick={p => { setPick(p); setSel(null) }} />
  const props = { plan: s.plan, looks: shown, selected: sel, onSelect: choose }
  return (
    <main className="floor">
      <section className="floor-map">
        <header><h1>Floor</h1><ul className="counts">{counts.map(([t, n]) => <li key={t} className={`tone tone-${t}`}>{n} {TONE_LABEL[t].toLowerCase()}</li>)}</ul><Segments label="Map view" value={view} onChange={setView} options={[['3d', '3D'], ['top', 'From above'], ['plan', 'Flat']]} /></header>
        {!s.plan.tables.length ? <Empty icon="map" title="Your hall is empty" text="Add your tables on the Hall map page and they appear here." /> : view === 'plan' ? <Plan2D {...props} /> : <Hall {...props} top={view === 'top'} walkTo={s.calls.filter(c => c.assignedTo).map(c => c.tableId)} brand={s.restaurant.color} />}
        <AnimatePresence>{pick && <motion.div className="pick" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}><b>{pick.kind === 'move' ? `Tap the free table for the guests at ${tableName(s, pick.visit.tableIds)}` : `Tap the table to join with ${tableName(s, pick.visit.tableIds)}`}</b><Button small onClick={() => setPick(null)}>Cancel</Button></motion.div>}</AnimatePresence>
      </section>
      <aside className="floor-side">{wide && panel ? panel : <><Queue onOpen={setSel} /><Waiting /></>}</aside>
      {!wide && <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? `Table ${tableName(s, [sel])}` : ''}>{panel}</Sheet>}
    </main>
  )
}

function Job({ table, title, text, at, tone, onOpen, children }: { table: string; title: string; text?: ReactNode; at: number; tone: Tone; onOpen: () => void; children: ReactNode }) {
  const t = useNow()
  return <motion.li layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 60 }} className={`job job-${tone}`}>
    <button type="button" className="job-head" onClick={onOpen}><span className="disc">{table}</span><span className="grow"><b>{title}</b>{text && <small>{text}</small>}</span><time className="num">{mmss(t - at)}</time></button>
    <div className="row">{children}</div>
  </motion.li>
}
function Queue({ onOpen }: { onOpen: (id: string) => void }) {
  const { s, me } = useStaff(), { act, busy } = useAct(), cur = s.restaurant.currency
  const go = (path: string, ok?: string, body: unknown = {}) => void act(() => api('/staff' + path, body), ok)
  const jobs: { at: number; rank: number; el: ReactNode }[] = []
  for (const c of s.calls) jobs.push({ at: c.createdAt, rank: c.assignedTo ? 1 : 0, el: <Job key={c.id} table={tableName(s, [c.tableId])} title={c.kind === 'waiter' ? 'Needs a waiter' : c.kind === 'bill' ? 'Wants the bill' : `Needs ${CALL_LABEL[c.kind].toLowerCase()}`} text={c.assignedName ? `${c.assignedTo === me.id ? 'You are' : c.assignedName + ' is'} on the way` : undefined} at={c.createdAt} tone={c.kind === 'bill' ? 'bill' : 'help'} onOpen={() => onOpen(c.tableId)}>{!c.assignedTo && <Button small kind="main" disabled={busy} onClick={() => go(`/call/${c.id}/take`)}>I will go</Button>}<Button small kind={c.assignedTo ? 'main' : 'soft'} icon="check" disabled={busy} onClick={() => go(`/call/${c.id}/done`)}>Done</Button></Job> })
  for (const v of s.visits) {
    if (v.takeaway) continue // These have their own page.
    const name = tableName(s, v.tableIds), open = () => onOpen(v.tableIds[0])
    for (const o of v.orders) {
      if (o.status === 'placed') jobs.push({ at: o.createdAt, rank: 0, el: <Job key={o.id} table={name} title="New order" text={o.items.map(i => `${i.qty} ${i.name}${i.size ? ` (${i.size})` : ''}${i.note ? `, ${i.note}` : ''}`).join('; ')} at={o.createdAt} tone="ordering" onOpen={open}><Button small kind="main" icon="fire" disabled={busy} onClick={() => go(`/order/${o.id}/accept`, 'Sent to the kitchen')}>Send to kitchen</Button><Button small disabled={busy} onClick={() => go(`/order/${o.id}/decline`, 'Order declined')}>Decline</Button></Job> })
      const ready = o.items.filter(i => i.status === 'ready')
      if (ready.length) jobs.push({ at: Math.min(...ready.map(i => i.readyAt ?? o.createdAt)), rank: 0, el: <Job key={o.id + 'r'} table={name} title="Food is ready" text={ready.map(i => `${i.qty} ${i.name}`).join(', ')} at={Math.min(...ready.map(i => i.readyAt ?? o.createdAt))} tone="eating" onOpen={open}><Button small kind="main" icon="check" disabled={busy} onClick={() => go(`/order/${o.id}/items`, undefined, { from: 'ready' })}>Served</Button></Job> })
    }
    for (const p of v.payments) if (p.status === 'pending') jobs.push({ at: p.createdAt, rank: 0, el: <Job key={p.id} table={name} title={`Collect ${money(p.amount + p.tip, cur)}`} text={`${METHOD_LABEL[p.method]}${p.tip ? `, includes ${money(p.tip, cur)} tip` : ''}${p.dinerId ? `, from ${v.diners.find(d => d.id === p.dinerId)?.name}` : ''}`} at={p.createdAt} tone="bill" onOpen={open}><Button small kind="main" icon="check" disabled={busy} onClick={() => go(`/payment/${p.id}/confirm`, 'Payment recorded')}>Received</Button><Button small disabled={busy} onClick={() => go(`/payment/${p.id}/cancel`)}>Cancel</Button></Job> })
  }
  jobs.sort((a, b) => a.rank - b.rank || a.at - b.at)
  return <div className="queue"><h2>Needs you now</h2>{jobs.length ? <ul><AnimatePresence initial={false}>{jobs.map(j => j.el)}</AnimatePresence></ul> : <Empty icon="check" title="All tables are happy" text="Calls, new orders, ready food and payments show up here." />}</div>
}
