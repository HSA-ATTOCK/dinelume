import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import { METHOD_LABEL, MONEY_IN, type Person, type Visit } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { dayIn } from '../../shared/time.ts'
import { api, useNow } from '../lib/api.ts'
import { Button, Empty, Field, Sheet, useAct, useToast } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
import { clockDay, mapLink, stageOf, type Stage } from './stage.ts'

const COLS: [Stage, string, string][] = [['new', 'New', 'Orders from your website land here.'], ['cooking', 'In the kitchen', 'Orders you accept move here.'], ['ready', 'Ready', 'Packed orders wait here.'], ['gone', 'On the road', 'Deliveries that left are here until they are paid.']]

export default function Takeaways() {
  const { s, me } = useStaff(), now = useNow(5000), toast = useToast(), { act, busy } = useAct(), [pay, setPay] = useState<string | null>(null), [people, setPeople] = useState<Person[]>([])
  const r = s.restaurant, g = r.settings, cur = r.currency, tz = g.tz, all = s.visits.filter(v => v.takeaway).sort((a, b) => a.takeaway!.pickupAt - b.takeaway!.pickupAt), paying = all.find(v => v.id === pay), brings = g.deliveryOn || all.some(v => v.takeaway!.delivery), drivers = people.filter(p => p.role === 'driver')
  useEffect(() => { if (brings) api<Person[]>('/staff/people').then(setPeople, () => {}) }, [brings])
  const copy = () => navigator.clipboard.writeText(`${location.origin}/order/${r.slug}`).then(() => toast('Link copied'), () => toast('Copying is not allowed here', true))
  const when = (at: number) => { const m = Math.round((at - now) / 60e3), t = clockDay(at, now, tz); return dayIn(at, tz) !== dayIn(now, tz) ? t : `${t}, ${m < 0 ? `${-m} min ago` : m < 90 ? `in ${m} min` : `in ${Math.round(m / 60)} hours`}` }
  const go = (v: Visit, out: boolean) => act(() => api(`/staff/takeaway/${v.id}/go`, { out }), out ? `${v.takeaway!.name} can see it is on the way` : 'Back under Ready')
  if (!g.takeawayOn && !g.deliveryOn && !all.length) return <Page title="Takeaway"><Empty icon="bag" title="Takeaway and delivery are off" text="Turn them on and guests can order from your website, then collect their food or have it brought to them.">{me.role === 'owner' && <Link className="btn btn-main" to="/app/settings">Open settings</Link>}</Empty></Page>
  return <Page title={brings ? 'Takeaway and delivery' : 'Takeaway'} actions={<><a className="btn btn-soft" href={'/order/' + r.slug} target="_blank" rel="noreferrer">See the order page</a><Button onClick={copy}>Copy its link</Button></>}>
    <div className="away-cols">{COLS.filter(([k]) => k !== 'gone' || brings).map(([k, name, text]) => { const list = all.filter(v => stageOf(v) === k); return <section key={k}><h2>{name}<span className="num">{list.length}</span></h2>
      {!list.length && <p className="dim">{text}</p>}
      <ul><AnimatePresence initial={false}>{list.map(v => { const o = v.orders[0], a = v.takeaway!, d = a.delivery, later = k === 'cooking' && o.acceptedAt! > now; return <motion.li key={v.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} className={`away-card away-${k}`}>
        <header><b className="num">{o.number}</b><span className="grow"><strong>{a.name}</strong>{a.phone && <a href={'tel:' + a.phone}>{a.phone}</a>}</span></header>
        <p className={a.pickupAt < now && (k !== 'ready' || d) ? 'late' : ''}>{d ? a.asap ? 'Deliver as soon as possible' : 'Deliver' : a.asap ? 'As soon as possible' : 'Collects'}, {when(a.pickupAt)}</p>
        {d && <p className="away-to"><a href={mapLink(d.address, d.area, g.address)} target="_blank" rel="noreferrer">{d.address}</a><span className="dim">{d.area}, {d.fee ? `${money(d.fee, cur)} delivery` : 'free delivery'}</span></p>}
        {k !== 'gone' && <ul>{o.items.filter(i => i.status !== 'cancelled').map(i => <li key={i.id}><b className="num">{i.qty}</b><span>{i.name}{i.size && `, ${i.size}`}{i.note && <em>{i.note}</em>}</span></li>)}</ul>}
        {later && <p className="dim">The kitchen starts: {clockDay(o.acceptedAt!, now, tz)}</p>}
        {d && k !== 'new' && (drivers.length ? <label className="away-driver"><span className="dim">Driver</span><select value={d.driverId ?? ''} disabled={busy} onChange={e => act(() => api(`/staff/takeaway/${v.id}/driver`, { uid: e.target.value || null }), 'Driver changed')}><option value="">Any driver</option>{drivers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label> : me.role === 'owner' && <p className="dim"><Link to="/app/team">Add a driver</Link> and they see their deliveries on their phone.</p>)}
        <footer><strong className="num">{v.bill.paid > 0 && v.bill.remaining > 0 ? `${money(v.bill.remaining, cur)} left` : money(v.bill.total || o.items.reduce((n, i) => n + i.price * i.qty, 0) + (d?.fee ?? 0), cur)}</strong>
          {k === 'new' && <><Button small disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/decline`, {}), 'Order declined')}>Decline</Button><Button small kind="main" icon="fire" disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/accept`, {}), 'Accepted')}>Accept</Button></>}
          {k === 'cooking' && !later && <Button small icon="check" disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/items`, { from: 'cooking' }), d ? 'Ready to take' : `${a.name} can see it is ready`)}>It is ready</Button>}
          {k === 'ready' && (d ? <Button small kind="main" icon="bike" disabled={busy} onClick={() => go(v, true)}>It has left</Button> : <Button small kind="main" icon="bag" onClick={() => setPay(v.id)}>Hand over</Button>)}
          {k === 'gone' && <><Button small disabled={busy} onClick={() => go(v, false)}>Not yet</Button><Button small kind="main" icon="check" onClick={() => setPay(v.id)}>Delivered</Button></>}</footer>
      </motion.li> })}</AnimatePresence></ul></section> })}</div>
    <Sheet open={!!paying} onClose={() => setPay(null)} title={paying ? `Order ${paying.orders[0].number} for ${paying.takeaway!.name}` : ''}>{paying && <HandOver v={paying} />}</Sheet>
  </Page>
}

/** Takes the money for an order that leaves, at the counter or at the door. It closes by itself, because a paid order is no longer in the list. */
export function HandOver({ v }: { v: Visit }) {
  const { s } = useStaff(), cur = s.restaurant.currency, left = v.bill.remaining, [code, setCode] = useState<string | null>(null), { act, busy } = useAct(), word = v.takeaway!.delivery ? 'delivered' : 'collected'
  const send = async (b: { method: string; code?: string }) => { if (await act(() => api(`/staff/takeaway/${v.id}/collect`, b), b.code ? 'Gift card used' : `Paid and ${word}`)) setCode(null) }
  if (!left) return <div className="stack"><p>Nothing left to pay.</p><Button kind="main" disabled={busy} onClick={() => send({ method: 'cash' })}>{v.takeaway!.delivery ? 'Delivered' : 'Handed over'}</Button></div>
  if (code !== null) return <form className="stack" onSubmit={e => { e.preventDefault(); void send({ method: 'gift', code }) }}><Field label="Gift card code" hint="If the card has less than the bill, you take the rest another way"><input required maxLength={20} autoFocus autoComplete="off" autoCapitalize="characters" placeholder="ABCDE-12345" value={code} onChange={e => setCode(e.target.value)} /></Field><div className="row"><Button onClick={() => setCode(null)}>Back</Button><Button type="submit" kind="main" className="grow" disabled={busy}>Use this card</Button></div></form>
  return <div className="stack"><p>Collect <b className="num">{money(left, cur)}</b>, then tap how they paid.</p><div className="away-pay">{MONEY_IN.map(m => <Button key={m} kind="main" disabled={busy} onClick={() => send({ method: m })}>{METHOD_LABEL[m]}</Button>)}<Button onClick={() => setCode('')}>{METHOD_LABEL.gift}</Button></div></div>
}
