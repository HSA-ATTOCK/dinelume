import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { METHOD_LABEL, type Forecast, type Method } from '../../shared/types.ts'
import { money, toMajor } from '../../shared/money.ts'
import { Hall } from '../hall/Hall.tsx'
import { api } from '../lib/api.ts'
import { Icon, StarShape } from '../lib/icons.tsx'
import { Button, Empty, IconButton, Spinner } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
import { useLooks } from './Floor.tsx'
import { Setup } from './Setup.tsx'

interface Report {
  today: { sales: number; tips: number; orders: number; bills: number; lastWeek: number }; days: { day: string; sales: number }[]; hours: { hour: number; sales: number }[]
  methods: { method: Method; sales: number }[]; best: { name: string; qty: number; sales: number }[]; reviews: { stars: number; text: string; created: number; name: string }[]; rating: { avg: number | null; n: number }; cards: number
}
const niceMax = (v: number) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 3, 4, 5, 6, 8, 10].find(k => k * p >= v)! * p }

/** One series, one colour. Hover or tab through the bars for exact values, or open the table underneath. */
export function Columns({ title, rows, every }: { title: string; rows: { key: string; label: string; full: string; v: number }[]; every: number }) {
  const { s } = useStaff(), cur = s.restaurant.currency, [at, setAt] = useState<number | null>(null), max = niceMax(Math.max(...rows.map(r => toMajor(r.v, cur))))
  const short = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 1 }).format(n), r = at === null ? null : rows[at]
  return <figure className="chart"><figcaption><h2>{title}</h2><output className="num">{r ? `${r.full}: ${money(r.v, cur)}` : ''}</output></figcaption>
    <div className="plot" onPointerLeave={() => setAt(null)}>{[1, 0.5, 0].map(k => <span key={k} className="grid-line" style={{ bottom: `${k * 100}%` }}><i className="num">{short(max * k)}</i></span>)}
      <div className="cols">{rows.map((x, i) => <button type="button" key={x.key} aria-label={`${x.full}: ${money(x.v, cur)}`} className={at === i ? 'on' : at !== null ? 'off' : ''} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}><i style={{ height: `${(toMajor(x.v, cur) / max) * 100}%` }} /></button>)}</div></div>
    <div className="cols x" aria-hidden="true">{rows.map((x, i) => <span key={x.key}>{i % every === 0 ? x.label : ''}</span>)}</div>
    <details><summary>See as a table</summary><table><tbody>{rows.map(x => <tr key={x.key}><th scope="row">{x.full}</th><td className="num">{money(x.v, cur)}</td></tr>)}</tbody></table></details>
  </figure>
}

/** Tomorrow in one line, and a place to ask. */
function Ahead() {
  const [f, setF] = useState<Forecast | null>(null), [on, setOn] = useState(false), [q, setQ] = useState(''), go = useNavigate()
  useEffect(() => { api<Forecast>('/staff/forecast').then(setF, () => {}); api<{ on: boolean }>('/staff/ask').then(x => setOn(x.on), () => {}) }, [])
  const buy = f?.buy.filter(b => b.buy).length ?? 0
  if (!on && !f?.guests) return null
  return <section className="ahead">{f?.guests && <Link to="/app/tomorrow"><b className="num">{f.guests.n}</b><span>guests expected tomorrow<small>{[f.booked.guests && `${f.booked.guests} have booked`, buy && `${buy} ${buy === 1 ? 'thing' : 'things'} to buy`].filter(Boolean).join(', ') || 'See what to prepare'}</small></span><Icon n="right" /></Link>}
    {on && <form onSubmit={e => { e.preventDefault(); go('/app/ask', { state: { q } }) }}><input required aria-label="Ask about your restaurant" maxLength={600} placeholder="Ask: why was Tuesday slow?" value={q} onChange={e => setQ(e.target.value)} /><IconButton type="submit" n="send" label="Ask" /></form>}</section>
}

export default function Overview() {
  const { s } = useStaff(), looks = useLooks(s), [r, setR] = useState<Report | null>(null), [bad, setBad] = useState(false), cur = s.restaurant.currency, $ = (n: number) => money(n, cur)
  const paid = s.visits.reduce((n, v) => n + v.bill.paid, 0)
  const load = () => { api<Report>('/staff/report').then(x => { setR(x); setBad(false) }, () => setBad(true)) }
  useEffect(load, [paid, s.visits.length])
  if (!r) return <Page title="Today">{bad ? <Empty icon="chart" title="The report did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner text="Adding it up" />}</Page>
  const busy = s.tables.filter(t => t.visitId).length, open = s.visits.reduce((n, v) => n + Math.max(0, v.bill.total - v.bill.paid), 0), diff = r.today.lastWeek ? Math.round((r.today.sales / r.today.lastWeek - 1) * 100) : null
  const top = Math.max(1, ...r.best.map(b => b.qty)), all = r.methods.reduce((n, m) => n + m.sales, 0), day = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T12:00Z'))
  const oh = +s.restaurant.settings.open.slice(0, 2), ch = +s.restaurant.settings.close.slice(0, 2), hours = r.hours.filter(h => (h.hour >= oh && h.hour <= ch) || h.sales)
  return <Page title="Today">
    <Setup />
    <section className="today">
      <div className="today-hall"><Hall plan={s.plan} looks={looks} locked label="Live hall" /><Link to="/app/floor" className="btn btn-soft small">Open the floor</Link></div>
      <div className="today-num"><p>Sales so far</p><strong className="num">{$(r.today.sales)}</strong>{diff !== null && <p className={diff >= 0 ? 'up' : 'down'}>{diff >= 0 ? `${diff}% up` : `${-diff}% down`} on this time last week</p>}
        <dl><div><dt>Tables taken</dt><dd>{busy} of {s.tables.length}</dd></div><div><dt>Orders</dt><dd>{r.today.orders}</dd></div><div><dt>Open bills</dt><dd>{$(open)}</dd></div><div><dt>Average bill</dt><dd>{r.today.bills ? $(Math.round(r.today.sales / r.today.bills)) : 'None yet'}</dd></div><div><dt>Tips</dt><dd>{$(r.today.tips)}</dd></div>{r.cards > 0 && <div><dt>Gift cards sold</dt><dd>{$(r.cards)}</dd></div>}</dl></div>
    </section>
    <Ahead />
    <div className="two"><Columns title="Sales, last 14 days" every={3} rows={r.days.map(d => ({ key: d.day, label: day(d.day, { day: 'numeric', month: 'short' }), full: day(d.day, { weekday: 'short', day: 'numeric', month: 'short' }), v: d.sales }))} /><Columns title="Busy hours, average day" every={2} rows={hours.map(h => ({ key: String(h.hour), label: String(h.hour).padStart(2, '0'), full: `${String(h.hour).padStart(2, '0')}:00`, v: h.sales }))} /></div>
    <div className="two">
      <section><h2>Best dishes, last 14 days</h2>{r.best.length ? <ol className="best">{r.best.map(b => <li key={b.name}><span>{b.name}</span><b className="num">{b.qty} sold</b><i style={{ width: `${(b.qty / top) * 100}%` }} /></li>)}</ol> : <p className="dim">Your most ordered dishes show up after the first orders.</p>}</section>
      <section><h2>How guests pay</h2>{all ? <dl className="sum">{r.methods.filter(m => m.sales).map(m => <div key={m.method}><dt>{METHOD_LABEL[m.method]}</dt><dd>{$(m.sales)} <span className="dim">{Math.round((m.sales / all) * 100)}%</span></dd></div>)}</dl> : <p className="dim">No payments yet.</p>}
        <h2 style={{ marginTop: 34 }}>Reviews{r.rating.avg !== null && <span className="rate"><StarShape size={20} />{r.rating.avg.toFixed(1)} from {r.rating.n}</span>}</h2>{r.reviews.length ? <ul className="reviews">{r.reviews.map(x => <li key={x.created + x.name}><b>{x.name}</b> gave {x.stars} of 5{x.text && <p>{x.text}</p>}</li>)}</ul> : <p className="dim">Guests can leave one after paying.</p>}</section>
    </div>
  </Page>
}
