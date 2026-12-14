import { useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { QueueEntry } from '../../shared/types.ts'
import { api, useNow } from '../lib/api.ts'
import { Button, Field, Sheet, Stepper, useAct } from '../lib/ui.tsx'
import { useStaff } from './Staff.tsx'

/** Walk-in guests waiting for a table, in the order they arrived. */
export function Waiting({ full }: { full?: boolean }) {
  const { s } = useStaff(), { act, busy } = useAct(), now = useNow(15000), [seat, setSeat] = useState<QueueEntry | null>(null), [add, setAdd] = useState(false), [f, set] = useState({ name: '', phone: '', email: '', party: 2 })
  const mins = (t: number) => Math.max(0, Math.floor((now - t) / 60e3)), go = (q: QueueEntry, status: string, ok: string) => void act(() => api('/staff/queue/' + q.id, { status }), ok)
  const open = s.plan.tables.filter(t => s.tables.find(x => x.id === t.id)?.visitId === null), fits = seat ? open.filter(t => t.seats >= seat.party).sort((a, b) => a.seats - b.seats) : []
  if (!full && !s.queue.length) return null
  const save = async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/staff/queue', f), `${f.name} is in the queue`)) { setAdd(false); set({ name: '', phone: '', email: '', party: 2 }) } }
  return <section className="waiting">
    <header className="row between wrap"><h2>Waiting at the door{s.queue.length > 0 && `: ${s.queue.length}`}</h2>{full && <div className="row wrap">{s.restaurant.settings.queueOn && <a className="btn btn-soft small" href={'/queue/' + s.restaurant.slug} target="_blank" rel="noreferrer">Guest queue page</a>}<Button small icon="plus" onClick={() => setAdd(true)}>Add guests</Button></div>}</header>
    {!s.queue.length && <p className="dim">Nobody is waiting. Walk-in guests can join by scanning the entrance code on the Table codes page.</p>}
    <ol><AnimatePresence initial={false}>{s.queue.map(q => <motion.li key={q.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} className={q.status === 'called' ? 'called' : ''}>
      <span className="disc" aria-label={`${q.party} guests`}>{q.party}</span><span className="grow"><b>{q.name}</b><small className="dim">{q.status === 'called' ? `Called ${mins(q.calledAt!)} min ago` : `Waiting ${mins(q.createdAt)} min`}{q.phone && `. ${q.phone}`}</small></span>
      <div className="row wrap">{q.status === 'waiting' && <Button small kind="main" icon="bell" disabled={busy} onClick={() => go(q, 'called', `${q.name} can see their table is ready`)}>Table ready</Button>}<Button small kind={q.status === 'called' ? 'main' : 'soft'} disabled={busy} onClick={() => setSeat(q)}>Seat</Button><Button small kind="ghost" disabled={busy} onClick={() => go(q, 'left', `${q.name} removed`)}>Remove</Button></div>
    </motion.li>)}</AnimatePresence></ol>
    <Sheet open={!!seat} onClose={() => setSeat(null)} title={seat ? `Seat ${seat.name}, ${seat.party} ${seat.party === 1 ? 'guest' : 'guests'}` : ''}>{seat && <div className="stack">{fits.length ? <><p className="dim">Free tables that fit, smallest first.</p><div className="seat-pick">{fits.map(t => { const booked = s.tables.find(x => x.id === t.id)?.tone === 'booked'; return <button type="button" key={t.id} disabled={busy} onClick={async () => { if (await act(() => api('/staff/seat', { tableId: t.id, guests: seat.party, queueId: seat.id }), `${seat.name} is at table ${t.label}`)) setSeat(null) }}><b>{t.label}</b><small>{booked ? 'Booked soon' : `Seats ${t.seats}`}</small></button> })}</div></> : <p>No free table fits {seat.party} guests yet.</p>}</div>}</Sheet>
    <Sheet open={add} onClose={() => setAdd(false)} title="Add guests to the queue"><form className="fields" onSubmit={save}><div className="row between"><b>Guests</b><Stepper label="Guests" max={30} value={f.party} onChange={n => set({ ...f, party: n })} /></div><Field label="Name"><input required maxLength={40} value={f.name} onChange={e => set({ ...f, name: e.target.value })} /></Field><Field label="Phone (optional)"><input type="tel" value={f.phone} onChange={e => set({ ...f, phone: e.target.value })} /></Field><Field label="Email (optional)" hint="We email them when you press Table ready, if emails are on."><input type="email" maxLength={120} value={f.email} onChange={e => set({ ...f, email: e.target.value })} /></Field><Button type="submit" kind="main" wide disabled={busy}>Add to the queue</Button></form></Sheet>
  </section>
}
