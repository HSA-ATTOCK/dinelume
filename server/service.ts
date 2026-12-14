import type { Booking, Call, CartItem, Diner, Dish, Menu, Order, Payment, Restaurant, StaffState, TableState, Tone, Visit } from '../shared/types.ts'
import { DINER_COLORS } from '../shared/types.ts'
import type { FloorPlan } from '../shared/floor.ts'
import { computeBill } from '../shared/money.ts'
import { happyAt, offer } from '../shared/hours.ts'
import { birthdayNear } from '../shared/time.ts'
import { queueOf } from './queue.ts'
import { cardTopic } from './loyalty.ts'
import { returnStock, takeStock } from './stock.ts'
import { blockedReason, Fail, id, sha, token, toRestaurant, type Ctx, type Row } from './core.ts'
import type { Stmt } from './db.ts'

const marks = (n: number) => Array(n).fill('?').join(',')
export const planOf = (r: Row) => JSON.parse(r.floor) as FloorPlan
export const bump = async (c: Ctx, rid: string, vid?: string | null, kind = 'state') => { await Promise.all([c.live.emit('r:' + rid, kind), vid && c.live.emit('v:' + vid, kind)]) }

export async function restaurantRow(c: Ctx, rid: string) {
  const r = await c.db.get('SELECT * FROM restaurants WHERE id=?', rid)
  if (!r) throw new Fail(404, 'Restaurant not found.')
  return r
}
export function assertActive(r: Restaurant) { const b = blockedReason(r); if (b) throw new Fail(402, b) }

// ---- menu
export const toDish = (d: Row): Dish => ({ ...JSON.parse(d.data), id: d.id, categoryId: d.cid, soldOut: !!d.sold_out })
export async function menuOf(c: Ctx, rid: string): Promise<Menu> {
  const [cats, dishes] = await Promise.all([c.db.all('SELECT id,name,sort,tr FROM categories WHERE rid=? ORDER BY sort', rid), c.db.all('SELECT * FROM dishes WHERE rid=? ORDER BY sort,seq', rid)])
  return { categories: cats.map(x => ({ id: x.id, name: x.name, sort: x.sort, tr: x.tr ? JSON.parse(x.tr) : undefined })), dishes: dishes.map(toDish) }
}
export async function dishOf(c: Ctx, rid: string, did: string) {
  const d = await c.db.get('SELECT * FROM dishes WHERE id=? AND rid=?', did, rid)
  if (!d) throw new Fail(404, 'That dish is no longer on the menu.')
  return toDish(d)
}
export function priceOf(d: Dish, size: string | null) {
  if (!d.sizes.length) return d.price
  const s = d.sizes.find(x => x.name === size)
  if (!s) throw new Fail(400, 'Choose a size first.')
  return s.price
}

/** What a dish costs at this moment, with a running happy hour taken off. */
export const nowPrice = (r: Restaurant, d: Dish, size: string | null) => offer(happyAt(r.settings, Date.now()).happy, d.categoryId, priceOf(d, size))

// ---- visits
const toItem = (i: Row) => ({ id: i.id, dishId: i.dish, name: i.name, size: i.size, price: i.price, qty: i.qty, note: i.note, station: i.station, status: i.status, dinerId: i.did, readyAt: i.ready })
const toPay = (p: Row): Payment => ({ id: p.id, visitId: p.vid, dinerId: p.did, amount: p.amount, tip: p.tip, method: p.method, status: p.status, createdAt: p.created })

export async function loadVisits(c: Ctx, r: Restaurant, rows: Row[]): Promise<Visit[]> {
  if (!rows.length) return []
  const ids = rows.map(v => v.id), q = marks(ids.length)
  const [diners, orders, items, pays, away] = await Promise.all([
    c.db.all(`SELECT d.*, (SELECT COALESCE(SUM(ok),0) FROM quiz WHERE did=d.id) score, (SELECT COUNT(*) FROM quiz WHERE did=d.id) answered, m.birthday, m.treated, m.welcome FROM diners d LEFT JOIN members m ON m.rid=? AND m.phone=d.phone WHERE d.vid IN (${q}) ORDER BY d.created,d.seq`, r.id, ...ids),
    c.db.all(`SELECT * FROM orders WHERE vid IN (${q}) ORDER BY created`, ...ids),
    c.db.all(`SELECT i.* FROM items i JOIN orders o ON o.id=i.oid WHERE o.vid IN (${q}) ORDER BY i.seq`, ...ids),
    c.db.all(`SELECT * FROM payments WHERE vid IN (${q}) AND status!='cancelled' ORDER BY created`, ...ids),
    c.db.all(`SELECT t.*, u.name driver_name FROM takeaway t LEFT JOIN users u ON u.id=t.driver WHERE t.vid IN (${q})`, ...ids),
  ])
  const now = Date.now()
  return rows.map(v => {
    const treat = v.closed ? undefined : diners.find(d => d.vid === v.id && canTreat(r, d, now))
    const t = away.find(x => x.vid === v.id), back = v.closed || !r.settings.winbackPct ? undefined : diners.find(d => d.vid === v.id && d.welcome > now)
    const tableIds: string[] = JSON.parse(v.tids)
    const os: Order[] = orders.filter(o => o.vid === v.id).map(o => ({
      id: o.id, number: o.number, visitId: v.id, status: o.status, createdAt: o.created, acceptedAt: o.accepted, dueAt: o.due, tables: tableIds,
      items: items.filter(i => i.oid === o.id).map(toItem),
    }))
    const payments = pays.filter(p => p.vid === v.id).map(toPay)
    return {
      id: v.id, tableIds, guests: v.guests, openedAt: v.opened, discountPct: v.discount,
      diners: diners.filter(d => d.vid === v.id).map((d): Diner => ({ id: d.id, name: d.name, color: d.color, score: d.score, answered: d.answered })),
      orders: os, payments, takeaway: t ? { code: t.code, name: t.name, phone: t.phone, pickupAt: t.pickup, asap: !!t.asap, delivery: t.delivery ? { address: t.address, area: t.area, fee: t.fee, driverId: t.driver, driverName: t.driver_name, goneAt: t.gone } : null } : null,
      birthday: treat ? { dinerId: treat.id, name: treat.name } : null, back: back ? { dinerId: back.id, name: back.name } : null,
      bill: computeBill(os.filter(o => o.status === 'accepted').flatMap(o => o.items), payments, { ...r.settings, servicePct: t ? 0 : r.settings.servicePct, discountPct: v.discount, fee: t?.fee }),
    }
  })
}
/** Whether this member's birthday discount can be used now. It counts once a year. */
export const canTreat = (r: Restaurant, m: Row, now: number) => r.settings.birthdayOn && !!m.birthday && (!m.treated || m.treated < now - 300 * 86400e3) && birthdayNear(m.birthday, now, r.settings.tz)
export const openVisits = async (c: Ctx, rid: string) => c.db.all('SELECT * FROM visits WHERE rid=? AND closed IS NULL ORDER BY opened', rid)
export const hasTable = (v: Row, tid: string) => (JSON.parse(v.tids) as string[]).includes(tid)
export const visitAt = async (c: Ctx, rid: string, tid: string) => (await openVisits(c, rid)).find(v => hasTable(v, tid))
export async function getVisit(c: Ctx, rid: string, vid: string, mustBeOpen = true) {
  const v = await c.db.get('SELECT * FROM visits WHERE id=? AND rid=?', vid, rid)
  if (!v) throw new Fail(404, 'That table visit was not found.')
  if (mustBeOpen && v.closed) throw new Fail(409, 'This table has already been closed.')
  return v
}
export const fullVisit = async (c: Ctx, r: Restaurant, v: Row) => (await loadVisits(c, r, [v]))[0]
export async function openVisit(c: Ctx, rid: string, tid: string, guests: number) {
  const t = await c.db.get('SELECT * FROM tables WHERE rid=? AND id=? AND live=1', rid, tid)
  if (!t) throw new Fail(404, 'That table does not exist.')
  if (await visitAt(c, rid, tid)) throw new Fail(409, `Table ${t.label} is already taken.`)
  const vid = id()
  await c.db.run('INSERT INTO visits(id,rid,tids,guests,opened) VALUES(?,?,?,?,?)', vid, rid, JSON.stringify([tid]), guests, Date.now())
  return (await c.db.get('SELECT * FROM visits WHERE id=?', vid))!
}
export async function addDiner(c: Ctx, v: Row, name: string) {
  const n = Number((await c.db.get('SELECT COUNT(*) n FROM diners WHERE vid=?', v.id))!.n)
  if (n >= 30) throw new Fail(409, 'This table is full. Ask a waiter for help.')
  const tok = token(), did = id()
  await c.db.run('INSERT INTO diners(id,vid,hash,name,color,created) VALUES(?,?,?,?,?,?)', did, v.id, sha(tok), name, DINER_COLORS[n % DINER_COLORS.length], Date.now())
  if (n + 1 > v.guests) await c.db.run('UPDATE visits SET guests=? WHERE id=?', n + 1, v.id)
  return { did, tok }
}
export async function cartOf(c: Ctx, r: Restaurant, vid: string): Promise<CartItem[]> {
  const [rows, menu] = await Promise.all([c.db.all('SELECT * FROM cart WHERE vid=? ORDER BY seq', vid), menuOf(c, r.id)])
  return rows.flatMap(x => {
    const dish = menu.dishes.find(d => d.id === x.dish); if (!dish) return []
    const size = dish.sizes.some(s => s.name === x.size) ? x.size : dish.sizes[0]?.name ?? null
    return [{ id: x.id, dinerId: x.did, dishId: x.dish, name: dish.name, size, price: x.deal ? dealPrice(r, menu, dish, size) : nowPrice(r, dish, size), qty: x.qty, note: x.note }]
  })
}
/** A deal price only holds while some dish on the menu still offers it. */
function dealPrice(r: Restaurant, menu: Menu, dish: Dish, size: string | null) {
  const offers = menu.dishes.filter(d => d.dealDishId === dish.id && d.dealPrice != null).map(d => d.dealPrice!)
  return Math.min(nowPrice(r, dish, size), ...offers)
}

/** `out` says that a dish sold out because its ingredients ran low. */
export interface Placed { oid: string; out: boolean }
export interface NewItem { dishId: string; size: string | null; qty: number; note: string; dinerId: string | null; price?: number; reward?: boolean }
export async function placeOrder(c: Ctx, r: Restaurant, vid: string, list: NewItem[], accept: boolean): Promise<Placed> {
  if (!list.length) throw new Fail(400, 'Add a dish first.')
  return await c.db.tx(async () => {
    const now = Date.now(), oid = id()
    const number = Number((await c.db.get('SELECT COALESCE(MAX(number),100) n FROM orders WHERE rid=?', r.id))!.n) + 1
    if ((await c.db.get('SELECT closed FROM visits WHERE id=?', vid))?.closed) throw new Fail(409, 'This table has already been closed.')
    const known = new Map((list.length ? await c.db.all(`SELECT * FROM dishes WHERE rid=? AND id IN (${marks(list.length)})`, r.id, ...list.map(l => l.dishId)) : []).map(d => [d.id as string, toDish(d)]))
    const dishes = list.map(l => { const d = known.get(l.dishId); if (!d) throw new Fail(404, 'That dish is no longer on the menu.'); return d })
    const out = dishes.filter(d => d.soldOut)
    if (out.length) throw new Fail(409, `${out[0].name} just sold out. Remove it to continue.`)
    const due = now + Math.max(...dishes.map(d => d.prepMin)) * 60000
    await c.db.batch([
      ['INSERT INTO orders(id,rid,vid,number,status,created,accepted,due) VALUES(?,?,?,?,?,?,?,?)', oid, r.id, vid, number, accept ? 'accepted' : 'placed', now, accept ? now : null, accept ? due : null],
      ...list.map((l, i): Stmt => {
        const d = dishes[i]
        return ['INSERT INTO items(id,oid,dish,name,size,price,qty,note,station,status,did,reward) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), oid, d.id, d.name, l.size, l.price ?? nowPrice(r, d, l.size), l.qty, l.note, d.station, accept ? 'cooking' : 'new', l.dinerId, l.reward ? 1 : 0]
      }),
    ])
    return { oid, out: accept && await takeStock(c, r.id, oid) }
  })
}
export async function acceptOrder(c: Ctx, r: Restaurant, oid: string): Promise<{ vid: string; out: boolean }> {
  return await c.db.tx(async () => {
    const now = Date.now()
    const o = await c.db.get("SELECT * FROM orders WHERE id=? AND rid=?", oid, r.id)
    if (!o) throw new Fail(404, 'Order not found.')
    if (o.status !== 'placed') throw new Fail(409, 'Someone already handled this order.')
    const prep = (await c.db.all('SELECT d.data FROM items i JOIN dishes d ON d.id=i.dish WHERE i.oid=?', oid)).map(d => JSON.parse(d.data).prepMin as number)
    // A takeaway for later counts as started when the kitchen has to begin, so it is hot at the collection time.
    const ms = Math.max(5, ...prep) * 60000, later = await c.db.get('SELECT pickup,delivery FROM takeaway WHERE vid=? AND asap=0', o.vid)
    // Food for a delivery has to leave earlier than it arrives.
    const pickup = later ? later.pickup - (later.delivery ? r.settings.deliveryDrive * 60000 : 0) : 0, start = Math.max(now, pickup - ms)
    await c.db.run("UPDATE orders SET status='accepted',accepted=?,due=? WHERE id=?", start, start + ms, oid)
    await c.db.run("UPDATE items SET status='cooking' WHERE oid=? AND status='new'", oid)
    return { vid: o.vid, out: await takeStock(c, r.id, oid) }
  })
}
/** Takes one dish off an order. Ingredients come back only when it was not cooked yet. */
export async function cancelItem(c: Ctx, r: Restaurant, i: Row) {
  await refundReward(c, r, 'id', i.id)
  await c.db.run("UPDATE items SET status='cancelled',ready=NULL,served=NULL WHERE id=?", i.id)
  return i.status === 'cooking' && await returnStock(c, r.id, i.id)
}
export async function refundReward(c: Ctx, r: Restaurant, where: string, key: string) {
  for (const i of await c.db.all(`SELECT d.phone FROM items i JOIN diners d ON d.id=i.did WHERE i.${where}=? AND i.reward=1 AND i.status!='cancelled'`, key))
    if (i.phone) await c.db.run(`UPDATE members SET ${balance(r)}=${balance(r)}+? WHERE rid=? AND phone=?`, rewardCost(r), r.id, i.phone)
}
/** The column a member collects in, and how much one reward costs. */
export const balance = (r: Restaurant) => r.settings.rewardMode === 'visits' ? 'stamps' : 'points'
export const rewardCost = (r: Restaurant) => r.settings.rewardMode === 'visits' ? r.settings.rewardVisits : r.settings.rewardThreshold
export async function closeVisit(c: Ctx, r: Restaurant, v: Row) {
  const now = Date.now()
  await c.db.batch([
    ['UPDATE visits SET closed=? WHERE id=?', now, v.id],
    ['UPDATE calls SET done=? WHERE vid=? AND done IS NULL', now, v.id],
    ['DELETE FROM cart WHERE vid=?', v.id],
    ["UPDATE payments SET status='cancelled' WHERE vid=? AND status='pending'", v.id],
    ["UPDATE orders SET status='declined' WHERE vid=? AND status='placed'", v.id],
    ["UPDATE items SET status='served',served=? WHERE status IN('cooking','ready') AND oid IN(SELECT id FROM orders WHERE vid=?)", now, v.id],
  ])
}
/** One point for every 10 whole currency units, shared evenly between the members at the table, and one stamp each for a paid visit. */
export async function awardPoints(c: Ctx, rid: string, vid: string, amount: number, perUnit: number) {
  if (amount <= 0) return
  const who = new Map((await c.db.all('SELECT phone,name FROM diners WHERE vid=? AND phone IS NOT NULL ORDER BY created', vid)).map(d => [d.phone as string, d.name as string]))
  const each = Math.floor(amount / perUnit / 10 / (who.size || 1)), spent = Math.round(amount / (who.size || 1))
  // Somebody whose card was scanned during this visit has their stamp already.
  for (const [p, name] of who) await c.db.run('UPDATE members SET points=points+?,stamps=stamps+1,visits=visits+1,spent=spent+?,last=?,stamped=?,name=? WHERE rid=? AND phone=? AND COALESCE(stamped,0)<(SELECT opened FROM visits WHERE id=?)', each, spent, Date.now(), Date.now(), name, rid, p, vid)
  for (const m of who.size ? await c.db.all(`SELECT card FROM members WHERE rid=? AND card IS NOT NULL AND phone IN (${marks(who.size)})`, rid, ...who.keys()) : []) await c.live.emit(cardTopic(m.card), 'state')
}

// ---- calls, bookings, floor state
export const toCall = (x: Row): Call => ({ id: x.id, kind: x.kind, visitId: x.vid, tableId: x.tid, createdAt: x.created, assignedTo: x.assigned, assignedName: x.uname ?? null, assignedAt: x.assigned_at })
export const callsOf = async (c: Ctx, rid: string, vid?: string) =>
  (await c.db.all('SELECT c.*, u.name uname FROM calls c LEFT JOIN users u ON u.id=c.assigned WHERE c.rid=? AND c.done IS NULL ORDER BY c.created', rid)).map(toCall).filter(x => !vid || x.visitId === vid)
export const toBooking = (b: Row): Booking => ({ id: b.id, code: b.code, tableId: b.tid, name: b.name, phone: b.phone, email: b.email, party: b.party, startsAt: b.starts, endsAt: b.ends, status: b.status, note: b.note })
/** Every table with a booking that overlaps this time. */
export const bookedTables = async (c: Ctx, rid: string, s: number, e: number) =>
  new Set((await c.db.all("SELECT tid FROM bookings WHERE rid=? AND status IN('booked','seated') AND starts<? AND ends>?", rid, e, s)).map(b => b.tid as string))

export function toneOf(v: Visit | undefined, calls: Call[], soon: boolean): Tone {
  if (!v) return soon ? 'booked' : 'free'
  if (calls.some(x => x.kind !== 'bill')) return 'help'
  if (calls.length || v.bill.pending) return 'bill'
  const items = v.orders.filter(o => o.status === 'accepted').flatMap(o => o.items).filter(i => i.status !== 'cancelled')
  if (items.some(i => i.status === 'cooking' || i.status === 'ready')) return 'cooking'
  return items.length && !v.orders.some(o => o.status === 'placed') ? 'eating' : 'ordering'
}
export async function staffState(c: Ctx, row: Row): Promise<StaffState> {
  const r = toRestaurant(row), now = Date.now(), plan = planOf(row)
  const [visits, calls, booked, queue] = await Promise.all([openVisits(c, r.id).then(async v => loadVisits(c, r, v)), callsOf(c, r.id), c.db.all("SELECT * FROM bookings WHERE rid=? AND ends>? AND starts<? ORDER BY starts", r.id, now - 12 * 3600e3, now + 60 * 86400e3), queueOf(c, r.id)]), bookings = booked.map(toBooking)
  const tables = plan.tables.map((t): TableState => {
    const v = visits.find(x => x.tableIds.includes(t.id))
    const next = bookings.find(b => b.tableId === t.id && b.status === 'booked' && b.endsAt > now) ?? null
    const tone = toneOf(v, calls.filter(x => x.visitId === v?.id), !!next && next.startsAt - now < r.settings.bookingMinutes * 60000)
    const at = v ? v.tableIds.indexOf(t.id) : 0
    const before = v ? v.tableIds.slice(0, at).reduce((s, x) => s + (plan.tables.find(p => p.id === x)?.seats ?? 0), 0) : 0
    return { id: t.id, tone, visitId: v?.id ?? null, seated: v ? Math.max(0, Math.min(t.seats, v.guests - before)) : 0, since: v?.openedAt ?? null, nextBooking: next }
  })
  return { restaurant: r, plan, tables, visits, calls, bookings, queue, ...happyAt(r.settings, now), now, blocked: blockedReason(r) }
}
