import { Hono } from 'hono'
import { z } from 'zod'
import type { Role, Visit } from '../shared/types.ts'
import type { FloorPlan } from '../shared/floor.ts'
import { MOST } from '../shared/config.ts'
import { toMinor } from '../shared/money.ts'
import { dayIn, timeIn, zonedToUtc } from '../shared/time.ts'
import { Fail, hashPass, id, token, toRestaurant, type Row } from './core.ts'
import { siteOf, siteSchema } from './site.ts'
import { body, dishSchema, email, int, key, maybeEmail, method, password, phone, planSchema, qty, settingsSchema, str, type C, type Env } from './input.ts'
import * as S from './service.ts'
import { bookBody, makeBooking } from './booking.ts'
import { joinQueue, queueChanged } from './queue.ts'
import { syncTables } from './setup.ts'
import { ownerRoutes } from './owner.ts'
import { notify } from './mail.ts'
import * as L from './letters.ts'
import type { Kit } from './app.ts'
import type { Tools } from './owner.ts'
import { cardCode, cardOf, cardRoutes, spendCard } from './cards.ts'
import { checkDishes, stockRoutes, warnLow } from './stock.ts'
import { peopleRoutes, TEAM } from './people.ts'
import { menuPhotoRoutes } from './menu-photo.ts'
import { scanRoutes } from './loyalty.ts'
import { insightRoutes } from './insight.ts'
import { alertOrder, pushRoutes } from './push.ts'
import { branchRoutes } from './branches.ts'
import { ownBilling } from './billing.ts'

type Next = () => Promise<void>
export function staffRoutes(app: Hono<Env>, { ctx, ip, userOf, stream }: Kit) {
  const { db, live } = ctx
  const st = new Hono<Env>()
  st.use('*', async (c, next) => {
    const u = await userOf(c); if (!u?.rid) throw new Fail(401, 'Sign in to continue.')
    const row = await S.restaurantRow(ctx, u.rid)
    if (row.status === 'pending' || row.status === 'declined') throw new Fail(403, 'This restaurant has not been approved yet.')
    c.set('user', u); c.set('rid', u.rid); c.set('row', row); c.set('r', toRestaurant(row))
    await next()
  })
  const roles = (...rs: Role[]) => async (c: C, next: Next) => { if (!rs.includes(c.get('user').role)) throw new Fail(403, 'Your login does not have access to this.'); await next() }
  const active = async (c: C, next: Next) => { S.assertActive(c.get('r')); await next() }
  const noDemo = async (c: C, next: Next) => { if (c.get('r').demo) throw new Fail(403, 'This is turned off in the demo.'); await next() }
  const floor = roles('owner', 'manager', 'waiter'), boss = roles('owner', 'manager'), owner = roles('owner'), cooks = roles('owner', 'manager', 'waiter', 'kitchen'), carry = roles('owner', 'manager', 'waiter', 'driver')
  const done = async (c: C, vid?: string | null, kind = 'state') => { await S.bump(ctx, c.get('rid'), vid, kind); return c.json({ ok: true }) }
  /** After an order took or gave back ingredients: the menu may have changed, and something may have run low. */
  const stocked = async (c: C, out: boolean) => { if (out) await S.bump(ctx, c.get('rid'), null, 'menu'); warnLow(ctx, c.get('r')) }
  const tableExists = async (rid: string, tid: string) => { if (!await db.get('SELECT 1 FROM tables WHERE rid=? AND id=? AND live=1', rid, tid)) throw new Fail(404, 'That table does not exist.') }
  const orderOf = async (c: C) => { const o = await db.get('SELECT * FROM orders WHERE id=? AND rid=?', c.req.param('id')!, c.get('rid')); if (!o) throw new Fail(404, 'Order not found.'); return o }

  /** Emails a guest about their takeaway, when this visit is one and they left an address. */
  const tellTaker = (c: C, vid: string, write: (t: Row, v: Visit) => ReturnType<typeof L.takeawayReady>) => notify(ctx, async () => {
    const t = await db.get('SELECT * FROM takeaway WHERE vid=? AND email IS NOT NULL', vid); if (!t) return []
    return [write(t, await S.fullVisit(ctx, c.get('r'), await S.getVisit(ctx, c.get('rid'), vid, false)))]
  })
  const maybeReady = (c: C, vid: string) => tellTaker(c, vid, (t, v) => { const i = v.orders[0].items.filter(i => i.status !== 'cancelled'); return i.length && i.every(i => i.status === 'ready') ? L.takeawayReady(ctx, c.get('row'), c.get('r'), t, v) : null })

  const seated = async (c: C) => { const v = await S.getVisit(ctx, c.get('rid'), c.req.param('id')!); if (v.tids === '[]') throw new Fail(409, 'A takeaway order has no table.'); return v }

  st.get('/live', async c => stream(c, ['r:' + c.get('rid')]))
  st.get('/state', async c => c.json(await S.staffState(ctx, c.get('row'))))
  st.get('/menu', async c => c.json(await S.menuOf(ctx, c.get('rid'))))

  // ---- floor
  st.post('/seat', active, floor, async c => {
    const b = await body(c, z.object({ tableId: key, guests: int(1, 30), bookingId: key.optional(), queueId: key.optional() })), rid = c.get('rid')
    const v = await db.tx(async () => {
      const v = await S.openVisit(ctx, rid, b.tableId, b.guests)
      if (b.bookingId && !await db.run("UPDATE bookings SET status='seated' WHERE id=? AND rid=? AND status='booked'", b.bookingId, rid)) throw new Fail(409, 'That booking was already handled.')
      if (b.queueId && !await db.run("UPDATE queue SET status='seated' WHERE id=? AND rid=? AND status IN('waiting','called')", b.queueId, rid)) throw new Fail(409, 'Those guests have already left the queue.')
      return v
    })
    if (b.queueId) await queueChanged(ctx, rid)
    return await done(c, v.id)
  })
  st.post('/visit/:id/move', active, floor, async c => {
    const b = await body(c, z.object({ tableId: key })), rid = c.get('rid')
    const v = await db.tx(async () => {
      const v = await seated(c)
      await tableExists(rid, b.tableId)
      if (await S.visitAt(ctx, rid, b.tableId)) throw new Fail(409, 'That table is taken. Merge them instead.')
      await db.run('UPDATE visits SET tids=? WHERE id=?', JSON.stringify([b.tableId]), v.id)
      await db.run('UPDATE calls SET tid=? WHERE vid=? AND done IS NULL', b.tableId, v.id)
      return v
    })
    return await done(c, v.id)
  })
  st.post('/visit/:id/merge', active, floor, async c => {
    const b = await body(c, z.object({ tableId: key })), rid = c.get('rid')
    const { v, other } = await db.tx(async () => {
      const v = await seated(c), other = await S.visitAt(ctx, rid, b.tableId)
      if (other?.id === v.id) throw new Fail(409, 'Those tables are already together.')
      await tableExists(rid, b.tableId)
      await db.run('UPDATE visits SET tids=?,guests=? WHERE id=?', JSON.stringify([...JSON.parse(v.tids), ...(other ? JSON.parse(other.tids) : [b.tableId])]), v.guests + (other?.guests ?? 0), v.id)
      if (!other) return { v, other }
      for (const t of ['diners', 'cart', 'orders', 'calls', 'payments', 'reviews']) await db.run(`UPDATE ${t} SET vid=? WHERE vid=?`, v.id, other.id)
      await db.run('UPDATE visits SET closed=? WHERE id=?', Date.now(), other.id)
      return { v, other }
    })
    if (other) await live.emit('v:' + other.id, 'moved')
    return await done(c, v.id)
  })
  st.post('/visit/:id/close', active, floor, async c => {
    const b = await body(c, z.object({ force: z.boolean().default(false) })), r = c.get('r')
    const v = await db.tx(async () => {
      const v = await S.getVisit(ctx, r.id, c.req.param('id')!), f = await S.fullVisit(ctx, r, v)
      if (f.bill.total > f.bill.paid) {
        if (!b.force) throw new Fail(409, 'The bill is not fully paid yet.')
        if (c.get('user').role === 'waiter') throw new Fail(403, 'Only a manager can close an unpaid table.')
      }
      await S.closeVisit(ctx, r, v); await S.awardPoints(ctx, r.id, v.id, f.bill.paid, toMinor(1, r.currency))
      return v
    })
    return await done(c, v.id)
  })
  st.post('/visit/:id/discount', active, boss, async c => {
    const b = await body(c, z.object({ pct: int(0, 100) })), v = await S.getVisit(ctx, c.get('rid'), c.req.param('id')!)
    await db.run('UPDATE visits SET discount=? WHERE id=?', b.pct, v.id)
    return await done(c, v.id)
  })
  const lines = z.array(z.object({ dishId: key, size: str(20).nullable(), qty, note: str(140).default('') })).min(1).max(60)
  st.post('/visit/:id/order', active, floor, async c => {
    const b = await body(c, z.object({ items: lines })), v = await S.getVisit(ctx, c.get('rid'), c.req.param('id')!)
    const p = await S.placeOrder(ctx, c.get('r'), v.id, b.items.map(i => ({ ...i, dinerId: null })), true)
    await stocked(c, p.out); alertOrder(ctx, c.get('row'), p.oid, 'cook')
    return await done(c, v.id, 'order')
  })
  /**
   * An order that was written down while the internet was away. Its ref is made on the phone, so sending it twice changes nothing.
   * Guests who sat down in the meantime get their table opened first. A dish that sold out since then is left out and named.
   */
  st.post('/late-order', active, floor, async c => {
    const b = await body(c, z.object({ ref: str(40, 8), tableId: key, visitId: key.nullable(), guests: int(1, 30), items: lines })), r = c.get('r')
    const x = await db.tx(async () => {
      const had = await db.get('SELECT id,vid FROM orders WHERE rid=? AND ref=?', r.id, b.ref); if (had) return { oid: null, vid: had.vid as string, out: false, missing: [] as string[] }
      let v = b.visitId ? await db.get('SELECT * FROM visits WHERE id=? AND rid=?', b.visitId, r.id) : undefined
      if (b.visitId && (!v || v.closed)) throw new Fail(409, 'This table has already been closed.')
      v ??= await S.visitAt(ctx, r.id, b.tableId) ?? await S.openVisit(ctx, r.id, b.tableId, b.guests)
      const menu = await S.menuOf(ctx, r.id), can = (i: (typeof b.items)[number]) => menu.dishes.some(d => d.id === i.dishId && !d.soldOut && (!d.sizes.length || d.sizes.some(z => z.name === i.size))), ok = b.items.filter(can)
      const missing = b.items.filter(i => !can(i)).map(i => menu.dishes.find(d => d.id === i.dishId)?.name ?? 'A dish that is no longer on the menu')
      if (!ok.length) throw new Fail(409, `${missing.join(', ')}: sold out.`)
      const p = await S.placeOrder(ctx, r, v.id, ok.map(i => ({ ...i, dinerId: null })), true)
      await db.run('UPDATE orders SET ref=? WHERE id=?', b.ref, p.oid)
      return { ...p, vid: v.id as string, missing }
    })
    if (x.oid) { await stocked(c, x.out); alertOrder(ctx, c.get('row'), x.oid, 'cook'); await S.bump(ctx, r.id, x.vid, 'order') }
    return c.json({ missing: x.missing })
  })
  st.post('/visit/:id/pay', active, floor, async c => {
    const b = await body(c, z.object({ amount: int(1, 1e12), tip: int(0, 1e9), method, code: cardCode.optional() })), r = c.get('r')
    const v = await db.tx(async () => {
      const v = await S.getVisit(ctx, r.id, c.req.param('id')!)
      if (b.amount > (await S.fullVisit(ctx, r, v)).bill.remaining) throw new Fail(409, 'That is more than what is left to pay.')
      const g = b.method === 'gift' ? await cardOf(ctx, r, 'code', b.code ?? '') : null
      if (g) await spendCard(ctx, r, g.id, b.amount + b.tip)
      await db.run("INSERT INTO payments(id,rid,vid,amount,tip,method,status,created,uid,card) VALUES(?,?,?,?,?,?,'confirmed',?,?,?)", id(), r.id, v.id, b.amount, b.tip, b.method, Date.now(), c.get('user').id, g?.id ?? null)
      return v
    })
    return await done(c, v.id)
  })
  st.post('/payment/:id/:act{confirm|cancel}', active, floor, async c => {
    const p = await db.get('SELECT * FROM payments WHERE id=? AND rid=?', c.req.param('id')!, c.get('rid')), yes = c.req.param('act')! === 'confirm'; if (!p) throw new Fail(404, 'Payment not found.')
    await db.tx(async () => {
      if (!await db.run("UPDATE payments SET status=?,created=?,uid=? WHERE id=? AND status='pending'", yes ? 'confirmed' : 'cancelled', Date.now(), c.get('user').id, p.id)) throw new Fail(409, 'Someone already handled this payment.')
      if (yes && p.card) await spendCard(ctx, c.get('r'), p.card, p.amount + p.tip)
    })
    await db.run("UPDATE calls SET done=? WHERE vid=? AND kind='bill' AND done IS NULL", Date.now(), p.vid)
    return await done(c, p.vid)
  })
  st.post('/call/:id/:act{take|done}', active, floor, async c => {
    const x = await db.get('SELECT * FROM calls WHERE id=? AND rid=?', c.req.param('id')!, c.get('rid')); if (!x) throw new Fail(404, 'Call not found.')
    if (c.req.param('act')! === 'done') await db.run('UPDATE calls SET done=? WHERE id=?', Date.now(), x.id)
    else if (!await db.run('UPDATE calls SET assigned=?,assigned_at=? WHERE id=? AND assigned IS NULL AND done IS NULL', c.get('user').id, Date.now(), x.id)) throw new Fail(409, 'Someone is already on the way.')
    return await done(c, x.vid)
  })

  // ---- orders
  st.post('/order/:id/accept', active, floor, async c => {
    const { vid, out } = await S.acceptOrder(ctx, c.get('r'), c.req.param('id')!)
    await stocked(c, out)
    tellTaker(c, vid, (t, v) => L.takeawayAnswered(ctx, c.get('row'), c.get('r'), t, v, true))
    alertOrder(ctx, c.get('row'), c.req.param('id')!, 'cook')
    return await done(c, vid, 'order')
  })
  st.post('/order/:id/decline', active, floor, async c => {
    const o = await orderOf(c)
    await db.tx(async () => {
      if (!await db.run("UPDATE orders SET status='declined' WHERE id=? AND status='placed'", o.id)) throw new Fail(409, 'Someone already handled this order.')
      await S.refundReward(ctx, c.get('r'), 'oid', o.id)
      const v = await S.getVisit(ctx, c.get('rid'), o.vid, false); if (v.tids === '[]') await S.closeVisit(ctx, c.get('r'), v)
    })
    tellTaker(c, o.vid, (t, v) => L.takeawayAnswered(ctx, c.get('row'), c.get('r'), t, v, false))
    return await done(c, o.vid)
  })
  st.post('/item/:id', active, cooks, async c => {
    const b = await body(c, z.object({ status: z.enum(['cooking', 'ready', 'served', 'cancelled']) }))
    const i = await db.get('SELECT i.*,o.vid FROM items i JOIN orders o ON o.id=i.oid WHERE i.id=? AND o.rid=?', c.req.param('id')!, c.get('rid')); if (!i) throw new Fail(404, 'Item not found.')
    const from: Record<string, string[]> = { cooking: ['ready'], ready: ['cooking', 'served'], served: ['ready', 'cooking'], cancelled: ['cooking', 'ready'] }
    if (b.status === 'cancelled' && !['owner', 'manager'].includes(c.get('user').role)) throw new Fail(403, 'Only a manager can cancel a dish.')
    if (b.status === i.status) return c.json({ ok: true })
    if (!from[b.status].includes(i.status)) throw new Fail(409, 'This dish has already moved on.')
    if (b.status === 'cancelled') await stocked(c, await db.tx(() => S.cancelItem(ctx, c.get('r'), i)))
    else await db.run('UPDATE items SET status=?,ready=?,served=? WHERE id=?', b.status, b.status === 'cooking' ? null : i.ready ?? Date.now(), b.status === 'served' ? Date.now() : null, i.id)
    if (b.status === 'ready' || b.status === 'cancelled') maybeReady(c, i.vid)
    if (b.status === 'ready' && i.status === 'cooking') alertOrder(ctx, c.get('row'), i.oid, 'ready')
    return await done(c, i.vid, b.status === 'ready' ? 'ready' : 'state')
  })
  st.post('/order/:id/items', active, cooks, async c => {
    const b = await body(c, z.object({ from: z.enum(['cooking', 'ready']), station: str(24).optional() })), o = await orderOf(c), to = b.from === 'cooking' ? 'ready' : 'served', s = b.station ?? null
    await db.run('UPDATE items SET status=?,ready=COALESCE(ready,?),served=? WHERE oid=? AND status=? AND (?::text IS NULL OR station=?)', to, Date.now(), to === 'served' ? Date.now() : null, o.id, b.from, s, s)
    if (to === 'ready') { maybeReady(c, o.vid); alertOrder(ctx, c.get('row'), o.id, 'ready') }
    return await done(c, o.vid, to === 'ready' ? 'ready' : 'state')
  })
  st.post('/order/:id/delay', active, cooks, async c => {
    const b = await body(c, z.object({ minutes: int(1, 60) })), o = await orderOf(c)
    if (o.status !== 'accepted') throw new Fail(409, 'Accept the order first.')
    await db.run('UPDATE orders SET due=GREATEST(due,?)+? WHERE id=?', Date.now(), b.minutes * 60e3, o.id)
    return await done(c, o.vid)
  })
  st.post('/soldout', active, cooks, async c => {
    const b = await body(c, z.object({ dishId: key, soldOut: z.boolean() }))
    await db.run('UPDATE dishes SET sold_out=?,auto_out=0 WHERE id=? AND rid=?', b.soldOut ? 1 : 0, b.dishId, c.get('rid'))
    return await done(c, null, 'menu')
  })

  // ---- bookings
  st.post('/booking', active, floor, async c => { const x = await makeBooking(ctx, c.get('row'), await body(c, bookBody)); await S.bump(ctx, c.get('rid')); return c.json(x) })
  st.post('/booking/:id', active, floor, async c => {
    const b = await body(c, z.object({ status: z.enum(['cancelled', 'noshow']) }))
    if (!await db.run("UPDATE bookings SET status=? WHERE id=? AND rid=? AND status='booked'", b.status, c.req.param('id')!, c.get('rid'))) throw new Fail(409, 'That booking was already handled.')
    if (b.status === 'cancelled') notify(ctx, async () => await L.bookingCancelled(ctx, c.get('row'), c.get('r'), (await db.get('SELECT * FROM bookings WHERE id=?', c.req.param('id')!))!, false))
    return await done(c)
  })

  // ---- walk-in queue
  st.post('/queue', active, floor, async c => {
    const b = await body(c, z.object({ name: str(40, 1), phone: z.literal('').or(phone), party: int(1, 30), email: maybeEmail }))
    await joinQueue(ctx, c.get('rid'), b); await queueChanged(ctx, c.get('rid'))
    return c.json({ ok: true })
  })
  st.post('/queue/:id', active, floor, async c => {
    const b = await body(c, z.object({ status: z.enum(['called', 'left']) })), rid = c.get('rid')
    if (!await db.run("UPDATE queue SET status=?,called=CASE WHEN ?='called' THEN ? ELSE called END WHERE id=? AND rid=? AND status IN('waiting','called')", b.status, b.status, Date.now(), c.req.param('id')!, rid)) throw new Fail(409, 'Those guests have already left the queue.')
    await queueChanged(ctx, rid)
    if (b.status === 'called') notify(ctx, async () => [L.tableReady(ctx, c.get('row'), c.get('r'), (await db.get('SELECT * FROM queue WHERE id=?', c.req.param('id')!))!)])
    return c.json({ ok: true })
  })

  // ---- owner
  st.get('/report', boss, async c => {
    const r = c.get('r'), z0 = r.settings.tz, now = Date.now(), today = dayIn(now, z0), noon = zonedToUtc(today, '12:00', z0)
    const days = Array.from({ length: 14 }, (_, i) => dayIn(noon - (13 - i) * 86400e3, z0)), start = zonedToUtc(days[0], '00:00', z0), t0 = zonedToUtc(today, '00:00', z0)
    const pays = (await db.all("SELECT amount,tip,method,created FROM payments WHERE rid=? AND status='confirmed' AND created>=?", r.id, start))
      .map(p => ({ amount: p.amount as number, tip: p.tip as number, method: p.method as string, created: p.created as number, day: dayIn(p.created, z0), hour: +timeIn(p.created, z0).slice(0, 2) }))
    const sum = (l: typeof pays) => l.reduce((s, p) => s + p.amount, 0), td = pays.filter(p => p.day === today)
    const avg = (await db.get('SELECT AVG(stars) a, COUNT(*) n FROM reviews WHERE rid=?', r.id))!
    return c.json({
      today: { sales: sum(td), tips: td.reduce((s, p) => s + p.tip, 0), orders: Number((await db.get("SELECT COUNT(*) n FROM orders WHERE rid=? AND status='accepted' AND created>=?", r.id, t0))!.n), bills: td.length, lastWeek: sum(pays.filter(p => p.day === days[6] && p.created <= now - 7 * 86400e3)) },
      days: days.map(d => ({ day: d, sales: sum(pays.filter(p => p.day === d)) })),
      hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: Math.round(sum(pays.filter(p => p.hour === h)) / 14) })),
      cards: Number((await db.get('SELECT COALESCE(SUM(amount),0) n FROM cards WHERE rid=? AND created>=?', r.id, t0))!.n),
      methods: ['cash', 'card', 'wallet', 'bank', 'gift'].map(m => ({ method: m, sales: sum(pays.filter(p => p.method === m)) })),
      best: await db.all("SELECT MAX(i.name) AS name, SUM(i.qty) qty, SUM(i.qty*i.price) sales FROM items i JOIN orders o ON o.id=i.oid WHERE o.rid=? AND o.status='accepted' AND i.status!='cancelled' AND o.created>=? GROUP BY i.dish ORDER BY qty DESC LIMIT 7", r.id, start),
      reviews: await db.all('SELECT r.stars,r.text,r.created,d.name FROM reviews r JOIN diners d ON d.id=r.did WHERE r.rid=? ORDER BY r.created DESC LIMIT 8', r.id), rating: { avg: avg.a, n: avg.n },
    })
  })
  /** Recipes are kept by size. A size that got a new name keeps its recipe, and one that is gone loses it. */
  const keepRecipe = async (rid: string, did: string, was: string[], now: string[]) => {
    const a = was.length ? was : [''], b = now.length ? now : ['']; if (a.join('/') === b.join('/')) return
    const to = (s: string) => b.includes(s) ? s : a.length === b.length ? b[a.indexOf(s)] : undefined, old = await db.all('SELECT * FROM recipes WHERE dish=?', did)
    const costs = JSON.parse((await db.get('SELECT costs FROM dishes WHERE id=?', did))!.costs ?? '{}') as Record<string, number>
    await db.tx(async () => {
      await db.batch([['DELETE FROM recipes WHERE dish=?', did], ...old.flatMap((x): [string, ...any[]][] => { const s = to(x.size); return s === undefined ? [] : [['INSERT INTO recipes(rid,dish,size,sid,qty) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING', rid, did, s, x.sid, x.qty]] }),
        ['UPDATE dishes SET costs=? WHERE id=?', JSON.stringify(Object.fromEntries(Object.entries(costs).flatMap(([s, n]) => { const x = to(s); return x === undefined ? [] : [[x, n]] }))), did]])
      await checkDishes(ctx, rid)
    })
  }
  st.post('/dish', boss, async c => {
    const { id: did, categoryId, ...data } = await body(c, dishSchema), rid = c.get('rid')
    if (!await db.get('SELECT 1 FROM categories WHERE id=? AND rid=?', categoryId, rid)) throw new Fail(404, 'Choose a menu section.')
    if (data.dealDishId) await S.dishOf(ctx, rid, data.dealDishId)
    if (did) {
      // A translation only stays while the words it translates are unchanged.
      const was = await S.dishOf(ctx, rid, did), tr = Object.fromEntries(Object.entries(was.tr ?? {}).map(([l, t]) => [l, { name: was.name === data.name ? t.name : undefined, description: was.description === data.description ? t.description : undefined }]))
      await db.run('UPDATE dishes SET data=?,cid=? WHERE id=? AND rid=?', JSON.stringify({ ...data, tr }), categoryId, did, rid)
      await keepRecipe(rid, did, was.sizes.map(s => s.name), data.sizes.map(s => s.name))
    }
    else await db.run('INSERT INTO dishes(id,rid,cid,data,sort) VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM dishes WHERE cid=?))', id(), rid, categoryId, JSON.stringify(data), categoryId)
    return await done(c, null, 'menu')
  })
  st.post('/dish/:id/delete', boss, async c => {
    const did = c.req.param('id')!
    await db.tx(async () => { if (await db.run('DELETE FROM dishes WHERE id=? AND rid=?', did, c.get('rid'))) await db.run('DELETE FROM cart WHERE dish=?', did) })
    return await done(c, null, 'menu')
  })
  st.post('/category', boss, async c => {
    const b = await body(c, z.object({ id: key.optional(), name: str(30, 1) })), rid = c.get('rid')
    if (b.id) await db.run('UPDATE categories SET tr=CASE WHEN name=? THEN tr END,name=? WHERE id=? AND rid=?', b.name, b.name, b.id, rid)
    else await db.run('INSERT INTO categories(id,rid,name,sort) VALUES(?,?,?,(SELECT COALESCE(MAX(sort),0)+1 FROM categories WHERE rid=?))', id(), rid, b.name, rid)
    return await done(c, null, 'menu')
  })
  st.post('/category/:id/delete', boss, async c => {
    const rid = c.get('rid'), cid = c.req.param('id')!
    if (await db.get('SELECT 1 FROM dishes WHERE cid=? AND rid=?', cid, rid)) throw new Fail(409, 'Move or delete the dishes in this section first.')
    await db.run('DELETE FROM categories WHERE id=? AND rid=?', cid, rid)
    return await done(c, null, 'menu')
  })
  st.post('/floor', boss, async c => {
    const p = await body(c, planSchema) as FloorPlan, rid = c.get('rid')
    await db.tx(async () => { await syncTables(ctx, rid, p); await db.run('UPDATE restaurants SET floor=? WHERE id=?', JSON.stringify(p), rid) })
    return await done(c)
  })
  st.get('/qr', boss, async c => c.json(await db.all("SELECT id,label,seats,qr FROM tables WHERE rid=? AND live=1 ORDER BY substring(label from '^[0-9]+')::numeric NULLS FIRST,label", c.get('rid'))))
  st.post('/qr/:id/renew', boss, noDemo, async c => { await db.run('UPDATE tables SET qr=? WHERE rid=? AND id=?', token().slice(0, 16), c.get('rid'), c.req.param('id')!); return c.json({ ok: true }) })
  st.post('/settings', owner, noDemo, async c => {
    const b = await body(c, settingsSchema)
    await db.run('UPDATE restaurants SET name=?,tagline=?,color=?,currency=?,logo=?,settings=? WHERE id=?', b.name, b.tagline, b.color, b.currency, b.logo, JSON.stringify(b.settings), c.get('rid'))
    return await done(c, null, 'menu')
  })
  st.get('/site', boss, async c => c.json(siteOf(await S.restaurantRow(ctx, c.get('rid')))))
  st.post('/site', boss, noDemo, async c => { const b = await body(c, siteSchema); await db.run('UPDATE restaurants SET site=? WHERE id=?', JSON.stringify(b), c.get('rid')); return c.json(b) })
  st.get('/team', owner, async c => c.json(await db.all(`SELECT id,name,email,role FROM users WHERE ${TEAM} ORDER BY seq`, c.get('rid'), c.get('rid'))))
  st.post('/team', owner, noDemo, async c => {
    const b = await body(c, z.object({ name: str(60, 1), email, password, role: z.enum(['manager', 'waiter', 'kitchen', 'driver']) }))
    if (Number((await db.get('SELECT COUNT(*) n FROM users WHERE rid=?', c.get('rid')))!.n) >= MOST.staff) throw new Fail(400, `You can have up to ${MOST.staff} logins.`)
    if (await db.get('SELECT 1 FROM users WHERE email=?', b.email)) throw new Fail(409, 'That email already has a login.')
    const uid = id()
    await db.run('INSERT INTO users(id,rid,email,name,pass,role) VALUES(?,?,?,?,?,?)', uid, c.get('rid'), b.email, b.name, hashPass(b.password), b.role)
    notify(ctx, async () => [await L.joinedTeam(ctx, c.get('r'), uid)])
    return c.json({ ok: true })
  })
  st.post('/team/:id/delete', owner, noDemo, async c => {
    if (!await db.run("DELETE FROM users WHERE id=? AND rid=? AND role!='owner'", c.req.param('id')!, c.get('rid'))) throw new Fail(409, 'The owner login cannot be removed.')
    return c.json({ ok: true })
  })
  st.post('/upload', boss, noDemo, async c => {
    const b = await body(c, z.object({ data: z.string().max(4.2e6, 'That photo is too large.') })), m = /^data:image\/(?:jpeg|png|webp);base64,(.+)$/.exec(b.data); if (!m) throw new Fail(400, 'Use a JPG, PNG or WebP photo.')
    const buf = Buffer.from(m[1], 'base64'), sig = buf.subarray(0, 12).toString('latin1')
    const ext = sig.startsWith('\xff\xd8\xff') ? 'jpg' : sig.startsWith('\x89PNG') ? 'png' : sig.startsWith('RIFF') && sig.endsWith('WEBP') ? 'webp' : null
    if (!ext) throw new Fail(400, 'That file is not a photo we can read.')
    const f = `${token()}.${ext}`; await db.run('INSERT INTO files(name,data,created) VALUES(?,?,?)', f, buf, Date.now())
    return c.json({ url: '/uploads/' + f })
  })
  const tools = { ctx, ip, boss, owner, active, floor, cooks, carry, noDemo, done } as Tools
  for (const add of [ownerRoutes, cardRoutes, stockRoutes, peopleRoutes, menuPhotoRoutes, branchRoutes, ownBilling, scanRoutes, insightRoutes, pushRoutes]) add(st, tools)
  app.route('/api/staff', st)
  app.get('/uploads/:f', async c => {
    const f = c.req.param('f'), x = /^[\w-]+\.(jpg|png|webp)$/.test(f) ? await db.get('SELECT data FROM files WHERE name=?', f) : undefined; if (!x) throw new Fail(404, 'Photo not found.')
    return c.body(new Uint8Array(x.data), 200, { 'Content-Type': f.endsWith('jpg') ? 'image/jpeg' : f.endsWith('png') ? 'image/png' : 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' })
  })
}
