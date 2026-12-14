import { useState } from 'react'
import type { Visit } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { api, useNow } from '../lib/api.ts'
import { Button, Empty, Sheet, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
import { HandOver } from './Takeaways.tsx'
import { clockDay, mapLink, stageOf } from './stage.ts'

/** A driver's phone: what to bring, where, and how much to collect at the door. */
export default function Driver() {
  const { s, me } = useStaff(), now = useNow(5000), { act, busy } = useAct(), [pay, setPay] = useState<string | null>(null), cur = s.restaurant.currency, tz = s.restaurant.settings.tz
  const all = s.visits.filter(v => v.takeaway?.delivery && stageOf(v) !== 'new' && (!v.takeaway.delivery.driverId || v.takeaway.delivery.driverId === me.id)).sort((a, b) => a.takeaway!.pickupAt - b.takeaway!.pickupAt), paying = all.find(v => v.id === pay)
  const groups: [string, Visit[]][] = [['On the road', all.filter(v => stageOf(v) === 'gone')], ['Ready to take', all.filter(v => stageOf(v) === 'ready')], ['Still cooking', all.filter(v => stageOf(v) === 'cooking')]]
  return <Page title="Deliveries">
    {!all.length && <Empty icon="bike" title="Nothing to deliver" text="New deliveries appear here by themselves, with a sound when the food is ready." />}
    {groups.map(([name, list]) => list.length > 0 && <section key={name} className="stack"><h2>{name}</h2><ul className="drive">{list.map(v => { const a = v.takeaway!, d = a.delivery!, st = stageOf(v), o = v.orders[0]; return <li key={v.id}>
      <header><b className="num">{o.number}</b><span className="grow"><strong>{a.name}</strong><small>{now > a.pickupAt ? 'Was due' : 'Due'} {clockDay(a.pickupAt, now, tz)}</small></span><b className="num">{v.bill.remaining ? money(v.bill.remaining, cur) : 'Paid'}</b></header>
      <p>{d.address}<small>{d.area}</small></p>
      {st !== 'cooking' && <p className="dim">{o.items.filter(i => i.status !== 'cancelled').map(i => `${i.qty} ${i.name}${i.size ? `, ${i.size}` : ''}`).join(', ')}</p>}
      <div className="row"><a className="btn btn-soft grow" href={mapLink(d.address, d.area, s.restaurant.settings.address)} target="_blank" rel="noreferrer">Show the way</a><a className="btn btn-soft grow" href={'tel:' + a.phone}>Call {a.name.split(' ')[0]}</a></div>
      {st === 'ready' && <Button kind="main" wide icon="bike" disabled={busy} onClick={() => act(() => api(`/staff/takeaway/${v.id}/go`, { out: true }), `${a.name} knows you are coming`)}>I am on my way</Button>}
      {st === 'gone' && <><Button kind="main" wide icon="check" onClick={() => setPay(v.id)}>Delivered</Button><Button kind="ghost" wide disabled={busy} onClick={() => act(() => api(`/staff/takeaway/${v.id}/go`, { out: false }), 'Back under ready to take')}>I have not left yet</Button></>}
    </li> })}</ul></section>)}
    <Sheet open={!!paying} onClose={() => setPay(null)} title={paying ? `Order ${paying.orders[0].number} for ${paying.takeaway!.name}` : ''}>{paying && <HandOver v={paying} />}</Sheet>
  </Page>
}
