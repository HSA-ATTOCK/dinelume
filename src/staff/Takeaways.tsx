import { useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import { METHOD_LABEL, type Method } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { dayIn } from '../../shared/time.ts'
import { api, useNow } from '../lib/api.ts'
import { Button, Empty, Sheet, useAct, useToast } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
import { clockDay, stageOf, type Stage } from './stage.ts'

const COLS: [Stage, string, string][] = [['new', 'New', 'Orders from your website land here.'], ['cooking', 'In the kitchen', 'Orders you accept move here.'], ['ready', 'Ready to collect', 'Packed orders wait here.']]

export default function Takeaways() {
  const { s, me } = useStaff(), now = useNow(5000), toast = useToast(), { act, busy } = useAct(), [pay, setPay] = useState<string | null>(null)
  const r = s.restaurant, cur = r.currency, tz = r.settings.tz, all = s.visits.filter(v => v.takeaway).sort((a, b) => a.takeaway!.pickupAt - b.takeaway!.pickupAt), paying = all.find(v => v.id === pay)
  const copy = () => navigator.clipboard.writeText(`${location.origin}/order/${r.slug}`).then(() => toast('Link copied'), () => toast('Copying is not allowed here', true))
  const when = (at: number) => { const m = Math.round((at - now) / 60e3), t = clockDay(at, now, tz); return dayIn(at, tz) !== dayIn(now, tz) ? t : `${t}, ${m < 0 ? `${-m} min ago` : m < 90 ? `in ${m} min` : `in ${Math.round(m / 60)} hours`}` }
  if (!r.settings.takeawayOn && !all.length) return <Page title="Takeaway"><Empty icon="bag" title="Takeaway is off" text="Turn it on and guests can order from your website, pick a time and pay when they collect.">{me.role === 'owner' && <Link className="btn btn-main" to="/app/settings">Open settings</Link>}</Empty></Page>
  return <Page title="Takeaway" actions={<><a className="btn btn-soft" href={'/order/' + r.slug} target="_blank" rel="noreferrer">See the order page</a><Button onClick={copy}>Copy its link</Button></>}>
    <div className="away-cols">{COLS.map(([k, name, text]) => { const list = all.filter(v => stageOf(v) === k); return <section key={k}><h2>{name}<span className="num">{list.length}</span></h2>
      {!list.length && <p className="dim">{text}</p>}
      <ul><AnimatePresence initial={false}>{list.map(v => { const o = v.orders[0], a = v.takeaway!, later = k === 'cooking' && o.acceptedAt! > now; return <motion.li key={v.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} className={`away-card away-${k}`}>
        <header><b className="num">{o.number}</b><span className="grow"><strong>{a.name}</strong>{a.phone && <a href={'tel:' + a.phone}>{a.phone}</a>}</span></header>
        <p className={a.pickupAt < now && k !== 'ready' ? 'late' : ''}>{a.asap ? 'As soon as possible' : 'Collects'}, {when(a.pickupAt)}</p>
        <ul>{o.items.filter(i => i.status !== 'cancelled').map(i => <li key={i.id}><b className="num">{i.qty}</b><span>{i.name}{i.size && `, ${i.size}`}{i.note && <em>{i.note}</em>}</span></li>)}</ul>
        {later && <p className="dim">The kitchen starts: {clockDay(o.acceptedAt!, now, tz)}</p>}
        <footer><strong className="num">{money(v.bill.total || o.items.reduce((n, i) => n + i.price * i.qty, 0), cur)}</strong>
          {k === 'new' && <><Button small disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/decline`, {}), 'Order declined')}>Decline</Button><Button small kind="main" icon="fire" disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/accept`, {}), 'Accepted')}>Accept</Button></>}
          {k === 'cooking' && !later && <Button small icon="check" disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/items`, { from: 'cooking' }), `${a.name} can see it is ready`)}>It is ready</Button>}
          {k === 'ready' && <Button small kind="main" icon="bag" onClick={() => setPay(v.id)}>Hand over</Button>}</footer>
      </motion.li> })}</AnimatePresence></ul></section> })}</div>
    <Sheet open={!!paying} onClose={() => setPay(null)} title={paying ? `Order ${paying.orders[0].number} for ${paying.takeaway!.name}` : ''}>{paying && <div className="stack"><p>{paying.bill.remaining ? <>Collect <b className="num">{money(paying.bill.remaining, cur)}</b>, then tap how they paid.</> : 'Nothing left to pay.'}</p><div className="away-pay">{(paying.bill.remaining ? Object.keys(METHOD_LABEL) as Method[] : ['cash' as Method]).map(m => <Button key={m} kind="main" disabled={busy} onClick={async () => { if (await act(() => api(`/staff/takeaway/${paying.id}/collect`, { method: m }), 'Paid and collected')) setPay(null) }}>{paying.bill.remaining ? METHOD_LABEL[m] : 'Handed over'}</Button>)}</div></div>}</Sheet>
  </Page>
}
