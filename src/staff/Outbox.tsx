import { useEffect, useState } from 'react'
import { timeIn } from '../../shared/time.ts'
import { Button, Sheet, useToast } from '../lib/ui.tsx'
import { again, drop, flush, useOutbox } from './lateOrders.ts'
import { useStaff } from './Staff.tsx'

/** The bar at the top while there is no connection, or while orders are still waiting to go out. */
export function OutboxBar() {
  const { s, online } = useStaff(), rid = s.restaurant.id, list = useOutbox(rid), bad = list.filter(x => x.no).length, wait = list.length - bad, [open, setOpen] = useState(false), toast = useToast()
  useEffect(() => {
    if (!online || !wait) return
    const go = () => void flush(rid).then(r => {
      if (r.sent) toast(r.sent === 1 ? 'The waiting order was sent to the kitchen' : `${r.sent} waiting orders were sent to the kitchen`)
      if (r.missing.length) toast(`Sold out by now, so not sent: ${r.missing.join(', ')}`, true)
    })
    go(); const t = setInterval(go, 8000); return () => clearInterval(t)
  }, [online, wait, rid])
  useEffect(() => { if (!list.length) setOpen(false) }, [list.length])
  const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`
  if (online && !list.length) return null
  return <><div className="offline" role="status"><span>{bad ? `${orders(bad)} could not be sent.` : online ? `Sending ${orders(wait)}.` : `No connection. ${wait ? `${orders(wait)} will be sent when it is back.` : 'You can still take orders, and they are sent when it is back.'} The rest may be out of date.`}</span>{list.length > 0 && <button type="button" onClick={() => setOpen(true)}>See {list.length === 1 ? 'it' : 'them'}</button>}</div>
    <Sheet open={open} onClose={() => setOpen(false)} title="Orders on this device"><ul className="stack late-list">{list.map(x => <li key={x.ref}><b>Table {x.table}, {timeIn(x.at, s.restaurant.settings.tz)}</b><span>{x.items.map(i => `${i.qty} ${i.name}${i.size ? ` (${i.size})` : ''}${i.note ? `, ${i.note}` : ''}`).join('; ')}</span>{x.no ? <p className="bad">{x.no}</p> : <small className="dim">Waiting for a connection</small>}<div className="row">{x.no && <Button small kind="main" onClick={() => again(x.ref)}>Try again</Button>}<Button small icon="trash" onClick={() => drop(x.ref)}>Delete this order</Button></div></li>)}</ul></Sheet></>
}
