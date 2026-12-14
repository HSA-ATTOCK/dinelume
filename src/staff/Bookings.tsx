import { useState } from 'react'
import { dayIn, timeIn } from '../../shared/time.ts'
import { api, useNow } from '../lib/api.ts'
import { Button, Empty, Sheet, useAct } from '../lib/ui.tsx'
import { BookForm } from '../site/Book.tsx'
import { Page, useStaff } from './Staff.tsx'
import { Waiting } from './Waiting.tsx'
import { tableName } from './Floor.tsx'

export default function Bookings() {
  const { s } = useStaff(), { act, busy } = useAct(), [add, setAdd] = useState(false), tz = s.restaurant.settings.tz, now = useNow(30000), today = dayIn(now, tz)
  const list = s.bookings.filter(b => b.status === 'booked' || (b.status === 'seated' && b.endsAt > now)), days = [...new Set(list.map(b => dayIn(b.startsAt, tz)))]
  const name = (d: string) => d === today ? 'Today' : d === dayIn(now + 86400e3, tz) ? 'Tomorrow' : new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00Z'))
  return <Page title="Bookings" actions={<><a className="btn btn-soft" href={`/book/${s.restaurant.slug}`} target="_blank" rel="noreferrer">Guest booking page</a><Button kind="main" icon="plus" onClick={() => setAdd(true)}>Add a booking</Button></>}>
    <Waiting full />
    {!list.length && <Empty icon="calendar" title="No bookings ahead" text="Share your booking page, or add one from a phone call." />}
    {days.map(d => <section key={d}><h2>{name(d)}</h2><ul className="bookings">{list.filter(b => dayIn(b.startsAt, tz) === d).map(b => { const free = s.tables.find(t => t.id === b.tableId)?.visitId === null, soon = b.startsAt - now < 60 * 60e3; return <li key={b.id}><time className="num">{timeIn(b.startsAt, tz)}</time><span className="disc">{tableName(s, [b.tableId])}</span><span className="grow"><b>{b.name}, {b.party} {b.party === 1 ? 'guest' : 'guests'}</b><small className="dim">{b.phone}{b.email && `, ${b.email}`}{b.note && `. ${b.note}`}</small></span>{b.status === 'seated' ? <span className="tone tone-eating">Seated</span> : <div className="row wrap">{soon && <Button small kind="main" disabled={busy || !free} onClick={() => act(() => api('/staff/seat', { tableId: b.tableId, guests: b.party, bookingId: b.id }), `${b.name} is seated`)}>{free ? 'Seat' : 'Table in use'}</Button>}{now > b.startsAt + 10 * 60e3 && <Button small disabled={busy} onClick={() => act(() => api('/staff/booking/' + b.id, { status: 'noshow' }), 'Table released')}>No show</Button>}<Button small kind="ghost" disabled={busy} onClick={() => act(() => api('/staff/booking/' + b.id, { status: 'cancelled' }), 'Booking cancelled')}>Cancel</Button></div>}</li> })}</ul></section>)}
    <Sheet open={add} onClose={() => setAdd(false)} title="Add a booking" wide><BookForm slug={s.restaurant.slug} staff onDone={() => setAdd(false)} /></Sheet>
  </Page>
}
