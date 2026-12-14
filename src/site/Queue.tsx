import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import type { PublicRestaurant } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { brandVars } from '../lib/color.ts'
import { chime } from '../lib/sound.ts'
import { Button, Field, Problem, Spinner, Stepper, useAct, usePageTitle } from '../lib/ui.tsx'
import './site.css'

const KEY = (slug: string) => 'queue:' + slug
export default function Queue() {
  const { slug = '' } = useParams(), go = useNavigate(), [i, set] = useState<{ restaurant: PublicRestaurant; reason: string | null; waiting: number } | null>(null), [bad, setBad] = useState(''), [f, setF] = useState({ name: '', phone: '', email: '', party: 2 }), { act, busy } = useAct(); usePageTitle(i ? `Queue at ${i.restaurant.name}` : 'Queue')
  useEffect(() => {
    // Someone who scans the door code again goes back to the place they already have.
    const had = localStorage.getItem(KEY(slug)), fresh = () => api('/queue/' + slug).then(set, e => setBad(e.message))
    if (had) api('/wait/' + had).then(w => ['waiting', 'called'].includes(w.status) ? go('/wait/' + had, { replace: true }) : fresh(), fresh); else void fresh()
  }, [slug, go])
  if (bad) return <Problem title="We could not open the queue" text={bad} />
  if (!i) return <div style={{ height: '100dvh' }}><Spinner /></div>
  if (i.reason) return <Problem title={i.restaurant.name} text={i.reason}><Link className="btn btn-main" to={'/book/' + slug}>Book a table for later</Link></Problem>
  const join = (e: FormEvent) => { e.preventDefault(); void act(async () => { const { code } = await api('/queue/' + slug, f); localStorage.setItem(KEY(slug), code); go('/wait/' + code) }) }
  return <main className="q-page" style={brandVars(i.restaurant.color)}>
    <Lanterns n={i.waiting} />
    <div className="q-text"><h1>{i.restaurant.name}</h1><p>{i.waiting ? `${i.waiting} ${i.waiting === 1 ? 'group is' : 'groups are'} waiting for a table.` : 'Nobody is waiting right now.'}</p></div>
    <form className="fields q-form" onSubmit={join}><div className="row between"><b>Guests</b><Stepper label="Guests" max={30} value={f.party} onChange={n => setF({ ...f, party: n })} /></div><Field label="Name"><input required maxLength={40} autoComplete="given-name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label="Phone"><input type="tel" required minLength={7} autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>{i.restaurant.emails && <Field label="Email (optional)" hint="We also email you when your table is ready."><input type="email" maxLength={120} autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>}<Button type="submit" kind="main" wide disabled={busy}>Join the queue</Button></form>
  </main>
}

/** One lantern for each group ahead, and a bright one for you. */
function Lanterns({ n, lit }: { n: number; lit?: boolean }) {
  const shown = Math.min(n, 5)
  return <div className={`lanterns ${lit ? 'lit' : ''}`} aria-hidden="true"><AnimatePresence initial={false}>{Array.from({ length: shown }, (_, k) => <motion.i key={'a' + (shown - k)} layout exit={{ y: -160, opacity: 0 }} transition={{ type: 'spring', damping: 20, stiffness: 120 }} style={{ '--k': k } as React.CSSProperties} />)}</AnimatePresence><motion.i layout className="me" style={{ '--k': shown } as React.CSSProperties} /></div>
}

interface W { restaurant: PublicRestaurant; name: string; party: number; status: 'waiting' | 'called' | 'seated' | 'left'; ahead: number; minutes: number | null }
export function Wait() {
  const { code } = useParams(), [w, set] = useState<W | null>(null), [bad, setBad] = useState(''), [sure, setSure] = useState(false), { act, busy } = useAct(), was = useRef('')
  const load = useCallback(() => api<W>('/wait/' + code).then(set, e => { if (e.status) setBad(e.message) }), [code])
  useEffect(() => {
    void load()
    const es = new EventSource(`/api/wait/${code}/live`); es.onmessage = () => void load()
    const t = setInterval(load, 30000), wake = () => { if (!document.hidden) void load() }; document.addEventListener('visibilitychange', wake)
    return () => { es.close(); clearInterval(t); document.removeEventListener('visibilitychange', wake) }
  }, [code, load])
  useEffect(() => { if (!w) return; if (w.status === 'called' && was.current === 'waiting') { chime('ready'); navigator.vibrate?.([250, 120, 250]) } was.current = w.status }, [w])
  usePageTitle(!w ? 'Queue' : w.status === 'called' ? 'Your table is ready' : w.status === 'waiting' ? `${w.ahead} ahead of you` : w.restaurant.name)
  if (bad) return <Problem title="We could not find your place" text={bad} />
  if (!w) return <div style={{ height: '100dvh' }}><Spinner /></div>
  const r = w.restaurant, style = brandVars(r.color)
  if (w.status === 'seated' || w.status === 'left') return <div style={style}><Problem title={w.status === 'seated' ? 'Enjoy your meal' : 'You have left the queue'} text={w.status === 'seated' ? 'Scan the code on your table to order.' : 'You can join again any time.'}>{w.status === 'left' && <Link className="btn btn-main" to={'/queue/' + r.slug}>Join again</Link>}</Problem></div>
  const ready = w.status === 'called'
  return <main className={`q-page ${ready ? 'ready' : ''}`} style={style}>
    <Lanterns n={ready ? 0 : w.ahead} lit={ready} />
    <div className="q-text" role="status"><h1>{ready ? 'Your table is ready' : w.ahead ? `${w.ahead} ahead of you` : 'You are next'}</h1><p>{ready ? `Please come to the front of ${r.name}, ${w.name}.` : w.minutes === null ? 'We will call you as soon as a table is free.' : w.minutes ? `About ${w.minutes} minutes for ${w.party} ${w.party === 1 ? 'guest' : 'guests'}. This is an estimate.` : 'It should not be long. Stay close.'}</p>{!ready && <p className="dim">Keep this page open. It changes by itself when your table is ready.</p>}</div>
    {sure ? <div className="row q-form"><Button className="grow" onClick={() => setSure(false)}>Stay</Button><Button className="grow" kind="danger" disabled={busy} onClick={() => act(async () => { await api(`/wait/${code}/leave`, {}); localStorage.removeItem(KEY(r.slug)); await load() })}>Yes, leave</Button></div> : <Button kind="ghost" onClick={() => setSure(true)}>Leave the queue</Button>}
  </main>
}
