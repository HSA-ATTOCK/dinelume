import { useState } from 'react'
import { METHOD_LABEL, TONE_LABEL, type Dish, type GiftCard, type Method, type Visit } from '../../shared/types.ts'
import { digits, money, toMajor, toMinor } from '../../shared/money.ts'
import { offer } from '../../shared/hours.ts'
import { mmss, timeIn } from '../../shared/time.ts'
import { api, useNow } from '../lib/api.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { Icon } from '../lib/icons.tsx'
import { Avatar, Button, Field, IconButton, Sheet, Stepper, useAct, useToast } from '../lib/ui.tsx'
import { place, useOutbox } from './lateOrders.ts'
import { useStaff } from './Staff.tsx'
import { tableName, type Picking } from './Floor.tsx'

const STATE = { new: 'Waiting', cooking: 'Cooking', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' }
export function TablePanel({ id, onClose, onPick }: { id: string; onClose: () => void; onPick: (p: Picking) => void }) {
  const { s, me, online } = useStaff(), late = useOutbox(s.restaurant.id).filter(x => x.tableId === id), t = s.plan.tables.find(x => x.id === id), st = s.tables.find(x => x.id === id), v = s.visits.find(x => x.id === st?.visitId), now = useNow(), { act, busy } = useAct()
  const [guests, setGuests] = useState(Math.min(2, t?.seats ?? 2)), [sheet, setSheet] = useState<'order' | 'pay' | 'discount' | 'close' | null>(null)
  if (!t || !st) return null
  const cur = s.restaurant.currency, $ = (n: number) => money(n, cur), boss = me.role === 'owner' || me.role === 'manager', b = st.nextBooking, close = () => setSheet(null)
  const head = <header className="row between panel-head"><h2><span className="disc">{v ? tableName(s, v.tableIds) : t.label}</span><span className={`tone tone-${st.tone}`}>{TONE_LABEL[st.tone]}</span></h2><IconButton n="x" label="Back to the list" onClick={onClose} /></header>
  const waits = late.length > 0 && <section className="booked"><h3>{late.length === 1 ? 'An order is' : `${late.length} orders are`} waiting on this device</h3>{late.map(x => <p key={x.ref}>{x.items.map(i => `${i.qty} ${i.name}`).join(', ')}</p>)}</section>
  if (!v) return <div className="panel">{head}{waits}
    <p className="dim">Seats {t.seats}</p>
    {b && <section className="booked"><h3>{b.name}, {b.party} {b.party === 1 ? 'guest' : 'guests'} at {timeIn(b.startsAt, s.restaurant.settings.tz)}</h3>{b.note && <p>{b.note}</p>}<Button kind="main" small disabled={busy} onClick={() => act(() => api('/staff/seat', { tableId: id, guests: b.party, bookingId: b.id }), `${b.name} is seated`)}>Seat this booking</Button></section>}
    <section className="stack"><div className="row between"><b>Walk-in guests</b><Stepper label="Guests" max={30} value={guests} onChange={setGuests} /></div>{online && <Button kind={b && st.tone === 'booked' ? 'soft' : 'main'} icon="users" wide disabled={busy} onClick={() => act(() => api('/staff/seat', { tableId: id, guests }))}>Seat guests</Button>}{!online && <Button kind="main" icon="plus" wide onClick={() => setSheet('order')}>Take order</Button>}</section>
    <Sheet open={sheet === 'order'} onClose={close} title={`Order for table ${t.label}`} wide><TakeOrder tableId={id} visitId={null} table={t.label} guests={guests} onDone={close} /></Sheet>
  </div>
  const due = v.bill.total - v.bill.paid
  return <div className="panel">{head}{waits}
    <div className="row wrap faces-row">{v.diners.map(d => <span key={d.id} className="row"><Avatar name={d.name} color={d.color} size={28} />{d.name}</span>)}<span className="dim">{v.guests} {v.guests === 1 ? 'guest' : 'guests'}, here {mmss(now - v.openedAt)}</span></div>
    {v.back && <section className="booked"><h3>{v.back.name} came back</h3><p className="dim">We promised {s.restaurant.settings.winbackPct}% off by email. It works once.</p><Button kind="main" small icon="gift" disabled={busy} onClick={() => act(() => api(`/staff/visit/${v.id}/welcome`, { dinerId: v.back!.dinerId }), `${s.restaurant.settings.winbackPct}% off`)}>Give the welcome back offer</Button></section>}
    {v.birthday && <section className="booked"><h3>{v.birthday.name} has a birthday this week</h3><p className="dim">Ask to see a date of birth, then take {s.restaurant.settings.birthdayPct}% off the whole bill. It works once a year.</p><Button kind="main" small icon="gift" disabled={busy} onClick={() => act(() => api(`/staff/visit/${v.id}/birthday`, { dinerId: v.birthday!.dinerId }), `${s.restaurant.settings.birthdayPct}% off`)}>Give the birthday offer</Button></section>}
    <div className="panel-orders">{v.orders.map(o => <section key={o.id}><h3 className="row between"><span>Order {o.number}</span>{o.status === 'placed' ? <Button small kind="main" disabled={busy} onClick={() => act(() => api(`/staff/order/${o.id}/accept`, {}), 'Sent to the kitchen')}>Send to kitchen</Button> : o.status === 'declined' ? <small className="dim">Declined</small> : null}</h3>
      <ul>{o.items.map(i => <li key={i.id} className={`st-${i.status}`}><b className="num">{i.qty}</b><span className="grow">{i.name}{i.size && `, ${i.size}`}{i.note && <small>{i.note}</small>}</span><small>{o.status === 'declined' ? 'Declined' : STATE[i.status]}</small>{o.status === 'accepted' && boss && (i.status === 'cooking' || i.status === 'ready') && <IconButton n="x" label={`Cancel ${i.name}`} disabled={busy} onClick={() => act(() => api('/staff/item/' + i.id, { status: 'cancelled' }), `${i.name} cancelled`)} />}</li>)}</ul></section>)}
      {!v.orders.length && <p className="dim">No orders yet. Guests can scan their code, or you can take the order here.</p>}</div>
    {v.bill.total > 0 && <dl className="sum"><div><dt>Total{v.discountPct > 0 && `, ${v.discountPct}% off`}</dt><dd>{$(v.bill.total)}</dd></div>{v.bill.paid > 0 && <div><dt>Paid</dt><dd>{$(v.bill.paid)}</dd></div>}<div className="left"><dt>Left to pay</dt><dd>{$(Math.max(0, due))}</dd></div></dl>}
    <div className="panel-acts"><Button kind="main" icon="plus" onClick={() => setSheet('order')}>Take order</Button><Button icon="cash" disabled={!v.bill.remaining} onClick={() => setSheet('pay')}>Take payment</Button><Button icon="move" onClick={() => onPick({ kind: 'move', visit: v })}>Move</Button><Button icon="merge" onClick={() => onPick({ kind: 'merge', visit: v })}>Merge</Button>{boss && <Button icon="gift" onClick={() => setSheet('discount')}>Discount</Button>}<Button icon="check" disabled={busy || (due > 0 && !boss)} onClick={() => due > 0 || v.orders.some(o => o.status === 'placed' || o.items.some(i => i.status === 'cooking')) ? setSheet('close') : void act(() => api(`/staff/visit/${v.id}/close`, {}), 'Table is free').then(ok => ok && onClose())}>Close table</Button></div>
    <Sheet open={sheet === 'order'} onClose={close} title={`Order for table ${tableName(s, v.tableIds)}`} wide><TakeOrder tableId={id} visitId={v.id} table={tableName(s, v.tableIds)} guests={v.guests} onDone={close} /></Sheet>
    <Sheet open={sheet === 'pay'} onClose={close} title="Take payment"><TakePay v={v} onDone={close} /></Sheet>
    <Sheet open={sheet === 'discount'} onClose={close} title="Discount the whole bill"><div className="stack"><div className="chips">{[0, 5, 10, 15, 20, 50, 100].map(p => <button type="button" key={p} aria-pressed={v.discountPct === p} disabled={busy} onClick={async () => { if (await act(() => api(`/staff/visit/${v.id}/discount`, { pct: p }), p ? `${p}% off` : 'Discount removed')) close() }}>{p ? `${p}%` : 'None'}</button>)}</div></div></Sheet>
    <Sheet open={sheet === 'close'} onClose={close} title="Close this table?"><div className="stack"><p>{due > 0 ? `${$(due)} is still unpaid and will not be counted as sales.` : 'Some dishes are not served yet.'} The guests will not be able to order from their phones any more.</p><div className="row"><Button onClick={close}>Keep it open</Button><Button kind="danger" disabled={busy} onClick={async () => { if (await act(() => api(`/staff/visit/${v.id}/close`, { force: true }), 'Table is free')) onClose() }}>Close anyway</Button></div></div></Sheet>
  </div>
}

/** Goes to the kitchen now, or waits on this device until the connection is back. */
function TakeOrder({ onDone, ...to }: { tableId: string; visitId: string | null; table: string; guests: number; onDone: () => void }) {
  const { menu, s } = useStaff(), [list, setList] = useState<{ d: Dish; size: string | null; qty: number; note: string }[]>([]), [q, setQ] = useState(''), { act, busy } = useAct(), toast = useToast(), cur = s.restaurant.currency
  const price = (d: Dish, size: string | null) => offer(s.happy, d.categoryId, d.sizes.find(x => x.name === size)?.price ?? d.price)
  const add = (d: Dish, size: string | null) => setList(l => l.some(x => x.d.id === d.id && x.size === size) ? l.map(x => x.d.id === d.id && x.size === size ? { ...x, qty: Math.min(50, x.qty + 1) } : x) : [...l, { d, size, qty: 1, note: '' }])
  const found = menu.dishes.filter(d => d.name.toLowerCase().includes(q.trim().toLowerCase()))
  return <div className="take">
    <div><input type="search" placeholder="Search dishes" aria-label="Search dishes" value={q} onChange={e => setQ(e.target.value)} />
      {menu.categories.filter(c => found.some(d => d.categoryId === c.id)).map(c => <section key={c.id}><h3>{c.name}</h3><div className="take-grid">{found.filter(d => d.categoryId === c.id).flatMap(d => (d.sizes.length ? d.sizes.map(x => x.name) : [null]).map(z => <button type="button" key={d.id + z} disabled={d.soldOut} onClick={() => add(d, z)}><span><DishPic dish={d} /></span><b>{d.name}{z && `, ${z}`}</b><small className="num">{d.soldOut ? 'Sold out' : money(price(d, z), cur)}</small></button>))}</div></section>)}</div>
    <div className="take-list">{!list.length && <p className="dim">Tap dishes to add them.</p>}<ul>{list.map((x, i) => <li key={x.d.id + x.size}><div className="row between"><b>{x.d.name}{x.size && `, ${x.size}`}</b><Stepper label={x.d.name} min={0} value={x.qty} onChange={n => setList(l => n ? l.map((y, k) => k === i ? { ...y, qty: n } : y) : l.filter((_, k) => k !== i))} /></div><input aria-label={`Note for ${x.d.name}`} placeholder="Note for the kitchen" maxLength={140} value={x.note} onChange={e => setList(l => l.map((y, k) => k === i ? { ...y, note: e.target.value } : y))} /></li>)}</ul>
      <Button kind="main" icon="fire" wide disabled={busy || !list.length} onClick={async () => { if (await act(async () => { const r = await place({ ...to, rid: s.restaurant.id, items: list.map(x => ({ dishId: x.d.id, name: x.d.name, size: x.size, qty: x.qty, note: x.note })) }); if (r.missing.length) toast(`Just sold out, so not sent: ${r.missing.join(', ')}`, true); else toast(r.kept ? 'Kept on this device. It is sent when the connection is back.' : 'Sent to the kitchen') })) onDone() }}>Send to kitchen{list.length > 0 && `, ${money(list.reduce((n, x) => n + x.qty * price(x.d, x.size), 0), cur)}`}</Button></div>
  </div>
}
function TakePay({ v, onDone }: { v: Visit; onDone: () => void }) {
  const { s } = useStaff(), cur = s.restaurant.currency, left = v.bill.remaining, [amount, setA] = useState(String(toMajor(left, cur))), [tip, setTip] = useState(''), [given, setGiven] = useState(''), [method, setM] = useState<Method>('cash'), [code, setCode] = useState(''), [card, setCard] = useState<GiftCard | null>(null), { act, busy } = useAct(), gift = method === 'gift'
  const a = toMinor(+amount || 0, cur), t = toMinor(+tip || 0, cur), change = toMinor(+given || 0, cur) - a - t, step = 10 ** -digits(cur)
  return <form className="stack" onSubmit={async e => { e.preventDefault(); if (await act(() => api(`/staff/visit/${v.id}/pay`, { amount: a, tip: gift ? 0 : t, method, code: gift ? code : undefined }), `${money(gift ? a : a + t, cur)} recorded`)) onDone() }}>
    <div className="chips">{(Object.keys(METHOD_LABEL) as Method[]).map(m => <button type="button" key={m} aria-pressed={method === m} onClick={() => setM(m)}>{METHOD_LABEL[m]}</button>)}</div>
    {gift && <div className="row" style={{ alignItems: 'end' }}><div className="grow"><Field label="Gift card code" hint={card ? `${money(card.rest, cur)} left on this card` : undefined}><input required maxLength={20} autoComplete="off" autoCapitalize="characters" placeholder="ABCDE-12345" value={code} onChange={e => { setCode(e.target.value); setCard(null) }} /></Field></div>{!card && <Button disabled={busy || !code.trim()} onClick={() => act(async () => { const g = await api<GiftCard>('/staff/cards/check', { code }); setCard(g); setA(String(toMajor(Math.min(left, g.rest), cur))) })}>Check</Button>}</div>}
    <div className="fields two"><Field label="Amount" hint={`${money(left, cur)} left to pay`}><input type="number" inputMode="decimal" required min={step} step={step} max={toMajor(left, cur)} value={amount} onChange={e => setA(e.target.value)} /></Field>{!gift && <Field label="Tip"><input type="number" inputMode="decimal" min={0} step={step} value={tip} onChange={e => setTip(e.target.value)} /></Field>}</div>
    {method === 'cash' && <Field label="Cash handed over" hint={given && change >= 0 ? `Give back ${money(change, cur)}` : given ? `${money(-change, cur)} short` : 'Works out the change'}><input type="number" inputMode="decimal" min={0} step={step} value={given} onChange={e => setGiven(e.target.value)} /></Field>}
    <Button type="submit" kind="main" wide disabled={busy || a <= 0 || a > left}><Icon n="check" />Record {money(gift ? a : a + t, cur)}</Button>
  </form>
}
