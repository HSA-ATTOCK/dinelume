import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Forecast, Unit } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { addDays, dayIn } from '../../shared/time.ts'
import { api, now } from '../lib/api.ts'
import { Button, Empty, Segments, Spinner } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

const name = (d: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T12:00Z'))
const amount = (n: number, u: Unit) => `${(Math.ceil(n / 100) / 10).toLocaleString('en', { maximumFractionDigits: 1 })}${u === 'piece' ? (Math.ceil(n / 1000) === 1 ? ' piece' : ' pieces') : ` ${u}`}`
/** What the next days should bring, and what to prepare and buy for them. */
export default function Tomorrow() {
  const { s } = useStaff(), today = dayIn(now(), s.restaurant.settings.tz), [day, setDay] = useState(addDays(today, 1)), [f, set] = useState<Forecast | null>(null), [bad, setBad] = useState(false), cur = s.restaurant.currency
  const load = () => { setBad(false); api<Forecast>('/staff/forecast?day=' + day).then(set, () => setBad(true)) }
  useEffect(load, [day])
  const days = [1, 2, 3, 4, 5, 6, 7].map(n => addDays(today, n)), get = f?.buy.filter(b => b.buy > 0) ?? [], cost = get.reduce((n, b) => n + (b.cost ?? 0), 0), peak = Math.max(1, ...(f?.hours.map(h => h.guests) ?? []))
  return <Page title="What to expect" actions={f?.guests && <Button icon="print" onClick={() => print()}>Print</Button>}>
    <Segments label="Day" value={day} onChange={setDay} options={days.map((d, i) => [d, i ? name(d, { weekday: 'short', day: 'numeric' }) : 'Tomorrow'] as const)} />
    {bad ? <Empty icon="calendar" title="The forecast did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : !f || f.day !== day ? <Spinner text="Looking at past weeks" /> : f.closed ? <Empty icon="calendar" title={`You are closed on ${name(day)}`} text={f.booked.tables ? `${f.booked.tables} ${f.booked.tables === 1 ? 'booking is' : 'bookings are'} on that day. Please call those guests.` : 'There is nothing to prepare.'} /> : !f.guests ? <Empty icon="chart" title="Not enough days to go by yet" text={`The forecast starts after about a week of serving guests here.${f.booked.guests ? ` So far, ${f.booked.guests} guests have booked for ${name(day)}.` : ''}`} /> : <>
      <section className="fc-top"><div><p>{name(day)}</p><strong className="num">{f.guests.n}<small>guests</small></strong><p>Most likely between {f.guests.low} and {f.guests.high}. {f.booked.guests ? `${f.booked.guests} of them have booked.` : 'Nobody has booked yet.'}</p>{f.past.length > 0 && <p className="dim">The last {f.past.length === 1 ? '' : `${f.past.length} `}{name(f.past[0].day, { weekday: 'long' })}{f.past.length === 1 ? '' : 's'} had {new Intl.ListFormat('en').format(f.past.map(p => String(p.guests)))} guests.</p>}{!f.past.length && <p className="dim">There are few {name(day, { weekday: 'long' })}s to go by, so this is the average of all days.</p>}</div>
        <figure className="fc-hours" role="img" aria-label={'Guests arriving: ' + f.hours.map(h => `${h.hour}:00, ${h.guests}`).join('; ')}>{f.hours.map(h => <div key={h.hour}><b className="num">{h.guests}</b><i style={{ height: `${h.guests / peak * 100}%` }} /><span>{String(h.hour).padStart(2, '0')}</span></div>)}<figcaption>Guests arriving each hour</figcaption></figure></section>
      <div className="two">
        <section><h2>To prepare</h2>{s.restaurant.settings.stations.concat(f.dishes.some(d => !s.restaurant.settings.stations.includes(d.station)) ? [''] : []).map(st => { const l = f.dishes.filter(d => st ? d.station === st : !s.restaurant.settings.stations.includes(d.station)); return l.length ? <div key={st} className="fc-list"><h3>{st || 'Other'}</h3><ul>{l.map(d => <li key={d.name}><span>{d.name}</span><b className="num">{d.qty}</b></li>)}</ul></div> : null })}</section>
        <section><h2>To buy</h2>{!f.recipes ? <p className="dim">Add your ingredients and recipes under <Link to="/app/stock">Stock</Link>, and the shopping list writes itself.</p> : get.length ? <div className="fc-list"><ul>{get.map(b => <li key={b.name}><span>{b.name}<small className="dim">You need {amount(b.need, b.unit)} and have {amount(Math.max(0, b.have), b.unit)}{b.need <= b.have && '. This keeps your minimum'}</small></span><b className="num">{amount(b.buy, b.unit)}</b></li>)}</ul>{cost > 0 && <p className="fc-sum"><span>About</span><b className="num">{money(cost, cur)}</b></p>}</div> : <p>Nothing. Your shelves have enough for the day.</p>}</section>
      </div>
      <p className="dim l-lead">This counts the same weekday over the last 8 weeks, newer weeks more, and adds your bookings. It cannot know about the weather, holidays or events nearby.</p></>}
  </Page>
}
