import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { FloorPlan } from '../../shared/floor.ts'
import type { PublicRestaurant } from '../../shared/types.ts'
import { isClosed } from '../../shared/hours.ts'
import { Hall, type TableLook } from '../hall/Hall.tsx'
import { Plan2D } from '../hall/Plan2D.tsx'
import { api } from '../lib/api.ts'
import { brandVars } from '../lib/color.ts'
import { Button, Field, Problem, Spinner, Stepper, useAct, usePageTitle, useToast } from '../lib/ui.tsx'
import './site.css'

/** The hour the hall should look like: the chosen time, or now. */
const hourOf = (t: string) => +t.slice(0, 2) + +t.slice(3) / 60
interface Info { restaurant: PublicRestaurant; plan: FloorPlan; today: string; nowTime: string; closed: boolean; minutes: number; taken: string[] }
const shift = (d: string, n: number) => new Date(Date.parse(d + 'T12:00Z') + n * 86400e3).toISOString().slice(0, 10)

/** Booking state shared by the guest page and the staff form. */
function useBooking(slug: string) {
  const [info, setInfo] = useState<Info | null>(null), [bad, setBad] = useState(''), [taken, setTaken] = useState<string[]>([]), [checked, setChecked] = useState(false)
  const [date, setDate] = useState(''), [time, setTime] = useState(''), [party, setParty] = useState(2), [table, setTable] = useState<string | null>(null), [again, setAgain] = useState(0), toast = useToast()
  useEffect(() => { api<Info>('/book/' + slug).then(i => { setInfo(i); let d = i.today; for (let n = 0; n < 59 && isClosed(i.restaurant, d); n++) d = shift(d, 1); setDate(d) }, e => setBad(e.message)) }, [slug])
  const times = useMemo(() => {
    if (!info || !date || isClosed(info.restaurant, date)) return []
    const out: string[] = []
    for (let m = 0; m < 1440; m += 30) { const t = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; if (t >= info.restaurant.open && t < info.restaurant.close && (date !== info.today || t > info.nowTime)) out.push(t) }
    return out
  }, [info, date])
  useEffect(() => { if (time && !times.includes(time)) setTime('') }, [times, time])
  useEffect(() => {
    setChecked(false); if (!date || !time) return
    let on = true
    api<Info>(`/book/${slug}?date=${date}&time=${encodeURIComponent(time)}`).then(i => { if (on) { setTaken(i.taken); setChecked(true); setTable(t => (t && i.taken.includes(t) ? null : t)) } }, e => { if (on) toast(e.message, true) })
    return () => { on = false }
  }, [slug, date, time, again, toast])
  const free = (id: string) => { const t = info?.plan.tables.find(t => t.id === id); return !!t && t.seats >= party && !taken.includes(id) }
  useEffect(() => { if (table && !free(table)) setTable(null) }, [party])
  const looks = useMemo(() => Object.fromEntries((info?.plan.tables ?? []).map(t => [t.id, (!checked ? { tone: 'free' } : taken.includes(t.id) ? { tone: 'free', sub: 'Taken', dim: true } : t.seats < party ? { tone: 'free', sub: `Seats ${t.seats}`, dim: true } : { tone: 'eating', sub: `Seats ${t.seats}` }) as TableLook])), [info, taken, party, checked])
  const choose = (id: string) => { if (!checked) toast('Choose a day and time first.', true); else if (free(id)) setTable(id); else toast(taken.includes(id) ? 'That table is taken at this time.' : 'That table is too small for your group.', true) }
  return { info, bad, date, setDate, time, setTime, times, party, setParty, table, choose, looks, checked, recheck: () => setAgain(n => n + 1), anyFree: info?.plan.tables.some(t => free(t.id)) ?? false }
}
type B = ReturnType<typeof useBooking>

function Fields({ b, slug, staff, onDone }: { b: B; slug: string; staff?: boolean; onDone: (code: string) => void }) {
  const { act, busy } = useAct(), [f, set] = useState({ name: '', phone: '', email: '', note: '' }), i = b.info!, t = i.plan.tables.find(t => t.id === b.table)
  const submit = async (e: FormEvent) => { e.preventDefault(); let code = ''; const ok = await act(async () => { code = (await api(staff ? '/staff/booking' : '/book/' + slug, { date: b.date, time: b.time, party: b.party, tableId: b.table, ...f })).code }, 'Table booked'); ok ? onDone(code) : b.recheck() }
  return <form className="fields" onSubmit={submit}>
    <div className="row between"><b>Guests</b><Stepper label="Guests" max={30} value={b.party} onChange={b.setParty} /></div>
    <Field label="Day"><input type="date" required min={i.today} max={shift(i.today, 59)} value={b.date} onChange={e => b.setDate(e.target.value)} /></Field>
    <div className="field"><span>Time</span>{b.times.length ? <div className="times">{b.times.map(x => <button type="button" key={x} aria-pressed={b.time === x} onClick={() => b.setTime(x)}>{x}</button>)}</div> : <p className="dim">{b.date && isClosed(i.restaurant, b.date) ? `${i.restaurant.name} is closed on this day. Try another one.` : 'No more times on this day. Try the next one.'}</p>}</div>
    <div className="chosen" aria-live="polite">{t ? <><b>Table {t.label}</b><p className="dim">Seats {t.seats}. Yours for {i.minutes} minutes.</p></> : <p>{!b.checked ? 'Choose a time to see which tables are free.' : b.anyFree ? 'Tap a lit table on the map.' : 'No table fits at this time. Try another one.'}</p>}</div>
    <Field label="Name"><input required maxLength={60} autoComplete={staff ? 'off' : 'name'} value={f.name} onChange={e => set({ ...f, name: e.target.value })} /></Field>
    <Field label="Phone"><input type="tel" required minLength={7} autoComplete={staff ? 'off' : 'tel'} value={f.phone} onChange={e => set({ ...f, phone: e.target.value })} /></Field>
    {i.restaurant.emails && <Field label="Email (optional)" hint={staff ? 'They get the booking and a reminder by email.' : 'We send your booking there, and a reminder before you come.'}><input type="email" maxLength={120} autoComplete={staff ? 'off' : 'email'} value={f.email} onChange={e => set({ ...f, email: e.target.value })} /></Field>}
    <Field label="Anything we should know? (optional)"><input maxLength={200} value={f.note} onChange={e => set({ ...f, note: e.target.value })} /></Field>
    <Button type="submit" kind="main" wide disabled={busy || !b.table || !b.checked}>{t ? `Book table ${t.label}` : 'Book table'}</Button>
  </form>
}
export function BookForm({ slug, staff, onDone }: { slug: string; staff?: boolean; onDone: () => void }) {
  const b = useBooking(slug)
  if (!b.info) return <Spinner />
  return <div className="fields two"><Plan2D plan={b.info.plan} looks={b.looks} selected={b.table} onSelect={b.choose} /><Fields b={b} slug={slug} staff={staff} onDone={onDone} /></div>
}
export default function Book() {
  const { slug = '' } = useParams(), [seat, setSeat] = useState(false), map = useRef<HTMLElement>(null), b = useBooking(slug), go = useNavigate(); usePageTitle(b.info ? `Book at ${b.info.restaurant.name}` : 'Book a table')
  if (b.bad) return <Problem title="Booking is not available" text={b.bad} />
  if (!b.info) return <div style={{ height: '100dvh' }}><Spinner text="Opening the hall" /></div>
  const r = b.info.restaurant, at = b.info.plan.tables.find(t => t.id === b.table), sitting = seat && !!at
  const sit = () => { setSeat(!sitting); map.current?.scrollIntoView({ block: 'start' }) }
  if (b.info.closed || !b.info.plan.tables.length) return <Problem title={`${r.name} is not taking online bookings`} text={r.phone ? `Please call ${r.phone}.` : 'Please contact the restaurant directly.'} />
  return <main className="book" style={brandVars(r.color)}>
    <section ref={map} className={`book-map ${sitting ? 'sitting' : ''}`}><header><h1>{r.name}</h1><p>{[r.tagline, r.address].filter(Boolean).join('. ')}</p></header><Hall plan={b.info.plan} looks={b.looks} selected={b.table} onSelect={b.choose} hour={hourOf(b.time || b.info.nowTime)} seat={sitting ? b.table : null} label="Choose your table" />{at && <div className="book-seat">{sitting && <p>{b.time ? `Table ${at.label} at ${b.time}. ` : ''}Drag to look around.</p>}<Button kind={sitting ? 'main' : 'soft'} icon={sitting ? 'map' : 'eye'} onClick={sit}>{sitting ? 'Back to the hall' : `See the view from table ${at.label}`}</Button></div>}{b.checked && !at && <div className="book-key"><span className="tone tone-eating">Free for you</span><span className="tone tone-free">Taken or too small</span></div>}</section>
    <section className="book-side"><h2>Book the table you want</h2><Fields b={b} slug={slug} onDone={c => go('/booking/' + c)} /></section>
  </main>
}
