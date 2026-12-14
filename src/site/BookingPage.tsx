import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Booking, PublicRestaurant } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { brandVars } from '../lib/color.ts'
import { Button, Problem, Spinner, useAct, usePageTitle } from '../lib/ui.tsx'
import './site.css'

interface Info { restaurant: PublicRestaurant; booking: Booking; table: string; date: string; time: string }
export default function BookingPage() {
  const { code } = useParams(), [i, set] = useState<Info | null>(null), [bad, setBad] = useState(''), [sure, setSure] = useState(false), { act, busy } = useAct(); usePageTitle('Your booking')
  const load = useCallback(() => api<Info>('/booking/' + code).then(set, e => setBad(e.message)), [code]); useEffect(() => { void load() }, [load])
  if (bad) return <Problem title="We could not find that booking" text={bad} />
  if (!i) return <div style={{ height: '100dvh' }}><Spinner /></div>
  const b = i.booking, r = i.restaurant, on = b.status === 'booked'
  return <main className="problem" style={brandVars(r.color)}>
    <h1>{on ? 'Your table is booked' : b.status === 'seated' ? 'Enjoy your meal' : 'This booking is cancelled'}</h1>
    <article className="pass-card"><header>Table<b>{i.table}</b>{r.name}</header><dl><dt>Day</dt><dd>{new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(i.date + 'T12:00Z'))}</dd><dt>Time</dt><dd>{i.time}</dd><dt>Guests</dt><dd>{b.party}</dd><dt>Name</dt><dd>{b.name}</dd>{r.address && <><dt>Address</dt><dd>{r.address}</dd></>}{b.note && <><dt>Note</dt><dd>{b.note}</dd></>}</dl></article>
    <p>{!on ? '' : b.email && r.emails ? `We are sending this to ${b.email}. You can cancel from the link in that email.` : 'Keep this page open or save its link to find or cancel your booking.'}</p>
    {on ? (sure ? <div className="row"><Button onClick={() => setSure(false)}>Keep it</Button><Button kind="danger" disabled={busy} onClick={() => act(async () => { await api(`/booking/${code}/cancel`, {}); await load() }, 'Booking cancelled')}>Yes, cancel</Button></div> : <Button kind="ghost" onClick={() => setSure(true)}>Cancel booking</Button>) : <Link className="btn btn-main" to={'/book/' + r.slug}>Book again</Link>}
  </main>
}
