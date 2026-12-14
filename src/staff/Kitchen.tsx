import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Order } from '../../shared/types.ts'
import { mmss, timeIn } from '../../shared/time.ts'
import { api, useNow } from '../lib/api.ts'
import { chime } from '../lib/sound.ts'
import { canSpeak } from '../lib/voice.ts'
import { Icon } from '../lib/icons.tsx'
import { Button, Empty, Segments, Sheet, Switch, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
import { clockDay } from './stage.ts'
import { placeName, tableName } from './Floor.tsx'
import { useHandsFree } from './useHandsFree.ts'
import { PrinterSheet, useTicketPrinter } from './PrinterSheet.tsx'

/** Green while on time, amber in the last third, red once the promised time has passed. */
export const urgency = (o: Pick<Order, 'acceptedAt' | 'dueAt'>, now: number) => now > o.dueAt! ? 'late' : (now - o.acceptedAt!) / (o.dueAt! - o.acceptedAt!) > 0.66 ? 'soon' : 'ok'

export default function Kitchen() {
  const { s, menu } = useStaff(), now = useNow(), { act, busy } = useAct(), [only, setOnly] = useState('all'), [stock, setStock] = useState(false), [recent, setRecent] = useState(false), [ahead, setAhead] = useState(false), [q, setQ] = useState('')
  const taken = s.visits.flatMap(v => v.orders.filter(o => o.status === 'accepted')), later = taken.filter(o => o.acceptedAt! > now).sort((a, b) => a.acceptedAt! - b.acceptedAt!), had = useRef(later.length)
  // A takeaway for later joins the board, with a sound, when it is time to start.
  useEffect(() => { if (later.length < had.current) chime('order'); had.current = later.length }, [later.length])
  const orders = taken.filter(o => o.acceptedAt! <= now).sort((a, b) => a.acceptedAt! - b.acceptedAt!)
  const free = useHandsFree(orders, only === 'all' ? undefined : only, o => placeName(s, o), o => s.visits.find(v => v.id === o.visitId)?.takeaway ? [] : o.tables.map(t => tableName(s, [t]))), [talk, setTalk] = useState(false)
  const printer = useTicketPrinter(orders), [setup, setSetup] = useState(false)
  const named = s.restaurant.settings.stations, stations = [...named, ...new Set(orders.flatMap(o => o.items.map(i => i.station)).filter(x => !named.includes(x)))]
  const cols = stations.filter(x => only === 'all' || only === x).map(station => ({ station, tickets: orders.filter(o => o.items.some(i => i.station === station && i.status === 'cooking')) }))
  const done = orders.flatMap(o => o.items.filter(i => i.status === 'ready').map(i => ({ o, i }))).sort((a, b) => b.i.readyAt! - a.i.readyAt!), out = menu.dishes.filter(d => d.soldOut).length
  return <Page title="Kitchen" fill actions={<><Segments label="Station" value={only} onChange={setOnly} options={[['all', 'All stations'], ...stations.map(x => [x, x] as const)]} />{later.length > 0 && <Button icon="clock" onClick={() => setAhead(true)}>Later ({later.length})</Button>}<Button icon="undo" onClick={() => setRecent(true)} disabled={!done.length}>Just finished</Button><Button icon="print" aria-label={printer.p.on ? 'Printer, on' : 'Printer, off'} onClick={() => setSetup(true)}>{printer.p.on ? 'Printing' : 'Printer'}</Button>{canSpeak && <Button icon="mic" kind={free.on ? 'main' : 'soft'} onClick={() => setTalk(true)}>{free.on ? 'Hands-free is on' : 'Hands-free'}</Button>}<Button onClick={() => setStock(true)}>Sold out{out > 0 && ` (${out})`}</Button></>}>
    {free.on && <p className="hands" role="status"><Icon n="mic" size={20} /><span>{free.deaf ? 'Reading new tickets aloud.' : free.line || 'Say: order 12 ready, or table 4 ready'}</span></p>}
    <div className="kds" style={{ '--cols': cols.length } as React.CSSProperties}>{cols.map(({ station, tickets }) => <section key={station}><h2>{station}<span className="num">{tickets.length}</span></h2>
      {!tickets.length && <Empty icon="check" title="Clear" text="New tickets land here." />}
      <ul><AnimatePresence initial={false}>{tickets.map(o => { const u = urgency(o, now), other = o.items.filter(i => i.station !== station && i.status === 'cooking').length; return (
        <motion.li key={o.id} layout initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0, scale: 0.94 }} transition={{ type: 'spring', damping: 26, stiffness: 280 }} className={`tick tick-${u}`}>
          <header><b>{placeName(s, o)}<small>Order {o.number}</small></b><time className="num">{u === 'late' && <span>Late </span>}{mmss(now - o.acceptedAt!)}</time></header>
          <ul>{o.items.filter(i => i.station === station && i.status !== 'cancelled').map(i => <li key={i.id}><button type="button" disabled={busy || i.status === 'served'} className={i.status !== 'cooking' ? 'ticked' : ''} aria-label={`${i.qty} ${i.name}, ${i.status === 'cooking' ? 'mark ready' : 'back to cooking'}`} onClick={() => act(() => api('/staff/item/' + i.id, { status: i.status === 'cooking' ? 'ready' : 'cooking' }))}><i>{i.status !== 'cooking' && <Icon n="check" size={18} />}</i><b className="num">{i.qty}</b><span>{i.name}{i.size && `, ${i.size}`}{i.note && <em>{i.note}</em>}</span></button></li>)}</ul>
          <footer><Button small kind="main" disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/items`, { from: 'cooking', station }))}>All ready</Button><Button small disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/delay`, { minutes: 5 }), 'Guests see 5 more minutes')}>+5 min</Button>{printer.p.on && <Button small icon="print" aria-label={`Print order ${o.number} again`} onClick={() => printer.print(o)} />}{other > 0 && <small>{other} more elsewhere</small>}</footer>
        </motion.li>) })}</AnimatePresence></ul></section>)}</div>
    <Sheet open={talk} onClose={() => setTalk(false)} title="Hands-free kitchen"><div className="stack"><p>New tickets are read aloud{only === 'all' ? '' : ` for ${only}`}, so nobody has to look at the screen.</p>{free.deaf ? <p className="blocked" style={{ margin: 0 }}>This browser cannot listen, or the microphone is not allowed. Chrome on a tablet or computer works.</p> : <><p>Then say, in English:</p><dl className="sum"><div><dt>Order 12 ready, or table 4 ready</dt><dd>Marks it ready</dd></div><div><dt>Order 12, five more minutes</dt><dd>Gives it more time</dd></div><div><dt>Read order 12</dt><dd>Reads it again</dd></div></dl></>}<Button kind="main" icon="mic" onClick={() => { free.turn(!free.on); setTalk(false) }}>{free.on ? 'Turn hands-free off' : 'Turn hands-free on'}</Button><p className="dim">Keep this page open and the sound up. Your browser turns speech into text, and some browsers use their maker's service for that. Check the board now and then, because a loud kitchen can hide a word.</p></div></Sheet>
    <Sheet open={setup} onClose={() => setSetup(false)} title="Kitchen printer"><PrinterSheet p={printer.p} set={printer.set} /></Sheet>
    <Sheet open={stock} onClose={() => setStock(false)} title="Sold out dishes"><div className="stack"><input type="search" aria-label="Search dishes" placeholder="Search dishes" value={q} onChange={e => setQ(e.target.value)} />{menu.dishes.filter(d => d.name.toLowerCase().includes(q.toLowerCase())).map(d => <div key={d.id} className="row between"><b>{d.name}</b><Switch on={!d.soldOut} label={d.soldOut ? 'Sold out' : 'Available'} onChange={v => act(() => api('/staff/soldout', { dishId: d.id, soldOut: !v }))} /></div>)}</div></Sheet>
    <Sheet open={ahead} onClose={() => setAhead(false)} title="Orders for later"><ul className="stack">{later.map(o => <li key={o.id} className="stack" style={{ gap: 4 }}><b>{placeName(s, o)}</b><span>Start: {clockDay(o.acceptedAt!, now, s.restaurant.settings.tz)}, ready by {timeIn(o.dueAt!, s.restaurant.settings.tz)}</span><span className="dim">{o.items.map(i => `${i.qty} ${i.name}`).join(', ')}</span></li>)}</ul><p className="dim" style={{ marginTop: 16 }}>These join the board by themselves when it is time to start.</p></Sheet>
    <Sheet open={recent} onClose={() => setRecent(false)} title="Just finished"><ul className="stack">{done.map(({ o, i }) => <li key={i.id} className="row between"><span><b>{placeName(s, o)}</b><br />{i.qty} {i.name}</span><Button small icon="undo" disabled={busy} onClick={() => act(() => api('/staff/item/' + i.id, { status: 'cooking' }), 'Back on the board')}>Put back</Button></li>)}{!done.length && <p className="dim">Nothing is waiting to be served.</p>}</ul></Sheet>
  </Page>
}
