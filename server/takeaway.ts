import type { Hono } from 'hono'
import { z } from 'zod'
import { happyAt, isOpenNow, pickupTimes } from '../shared/hours.ts'
import { money } from '../shared/money.ts'
import { dayIn, zonedToUtc } from '../shared/time.ts'
import type { Pickup, Restaurant, TakeawayPage } from '../shared/types.ts'
import { blockedReason, Fail, id, token, toRestaurant } from './core.ts'
import { body, date, key, maybeEmail, phone, qty, str, time, type Env } from './input.ts'
import * as S from './service.ts'
import { notify } from './mail.ts'
import { takeawayCancelled, takeawaySent } from './letters.ts'
import { alertOrder } from './push.ts'
import { pub, type Kit } from './app.ts'

const OPEN_MAX = 60
export function takeawayRoutes(app: Hono<Env>, { ctx, ip, stream }: Kit) {
  const { db, limit } = ctx
  const bySlug = async (s: string) => { const r = await db.get('SELECT * FROM restaurants WHERE slug=?', s); if (!r) throw new Fail(404, 'We could not find that restaurant.'); return toRestaurant(r) }
  const byCode = async (code: string) => { const t = await db.get('SELECT * FROM takeaway WHERE code=?', code); if (!t) throw new Fail(404, 'We could not find that order.'); return t }
  const brings = (r: Restaurant) => r.settings.deliveryOn && r.settings.areas.length > 0
  const shut = (r: Restaurant) => blockedReason(r) || !(r.settings.takeawayOn || brings(r)) ? 'This restaurant is not taking takeaway orders online.' : null
  /** The earliest time when the kitchen is open now, or null. The demo kitchen never closes. `drive` is the time on the road. */
  const asap = (r: Restaurant, now: number, drive = 0) => r.demo || isOpenNow(r.settings, now) ? now + (r.settings.takeawayLead + drive) * 60e3 : null
  const days = (r: Restaurant, now: number, drive = 0) => {
    const noon = zonedToUtc(dayIn(now, r.settings.tz), '12:00', r.settings.tz)
    return Array.from({ length: 7 }, (_, i) => dayIn(noon + i * 86400e3, r.settings.tz)).map(d => ({ date: d, times: pickupTimes({ ...r.settings, takeawayLead: r.settings.takeawayLead + drive }, d, now) })).filter(d => d.times.length)
  }
  const prize = async (r: Restaurant) => r.settings.rewardDishId ? await db.get('SELECT * FROM dishes WHERE id=? AND rid=?', r.settings.rewardDishId, r.id) : undefined
  const open = async (rid: string, phone: string | null) => Number((await db.get('SELECT COUNT(*) n FROM takeaway t JOIN visits v ON v.id=t.vid WHERE t.rid=? AND (?::text IS NULL OR t.phone=?) AND v.closed IS NULL', rid, phone, phone))!.n)

  app.get('/api/takeaway/:slug', async c => {
    const r = await bySlug(c.req.param('slug')), now = Date.now(), reason = shut(r), m = await S.menuOf(ctx, r.id), p = await prize(r)
    const out: TakeawayPage = {
      collect: r.settings.takeawayOn, delivery: brings(r) ? { areas: r.settings.areas, drive: r.settings.deliveryDrive, days: days(r, now, r.settings.deliveryDrive) } : null,
      restaurant: pub(ctx, r), reason, menu: reason ? { categories: [], dishes: [] } : { ...m, dishes: m.dishes.map(d => ({ ...d, dealDishId: null, dealPrice: null })) },
      ...happyAt(r.settings, now), now, asapAt: asap(r, now), days: days(r, now), taxPct: r.settings.taxPct, reward: p ? S.toDish(p).name : null,
    }
    return c.json(out)
  })
  app.post('/api/takeaway/:slug', async c => {
    await limit.check('takeaway:' + ip(c), 12, 3600e3)
    const r = await bySlug(c.req.param('slug')), reason = shut(r), now = Date.now(); if (reason) throw new Fail(409, reason)
    const b = await body(c, z.object({
      name: str(40, 1), phone, email: maybeEmail, collect: z.boolean().default(false), pickup: z.object({ date, time }).nullable(),
      bring: z.object({ address: str(200, 5), area: str(40, 1) }).nullable().default(null),
      items: z.array(z.object({ dishId: key, size: str(20).nullable(), qty, note: str(140).default('') })).min(1, 'Add a dish first.').max(40),
    }))
    const area = b.bring && brings(r) ? r.settings.areas.find(a => a.name === b.bring!.area) : null, drive = b.bring ? r.settings.deliveryDrive : 0
    if (b.bring ? !area : !r.settings.takeawayOn) throw new Fail(409, b.bring ? 'The restaurant does not deliver there. Choose another area.' : 'This restaurant only delivers.')
    const at = b.pickup ? zonedToUtc(b.pickup.date, b.pickup.time, r.settings.tz) : asap(r, now, drive)
    if (at === null) throw new Fail(409, 'The kitchen is closed right now. Choose a later time.')
    if (b.pickup && !days(r, now, drive).some(d => d.date === b.pickup!.date && d.times.includes(b.pickup!.time))) throw new Fail(409, 'That time is no longer available. Choose another one.')
    const code = token().slice(0, 16)
    const vid = await db.tx(async () => {
      if (await open(r.id, null) >= OPEN_MAX) throw new Fail(409, 'The kitchen is full right now. Please call the restaurant.')
      if (await open(r.id, b.phone) >= 3) throw new Fail(409, 'You already have 3 open orders here.')
      const vid = id()
      await db.run("INSERT INTO visits(id,rid,tids,guests,opened) VALUES(?,?,'[]',0,?)", vid, r.id, now)
      await db.run('INSERT INTO takeaway(vid,rid,code,name,phone,pickup,asap,email,delivery,address,area,fee) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', vid, r.id, code, b.name, b.phone, at, b.pickup ? 0 : 1, b.email || null, area ? 1 : 0, b.bring?.address ?? null, area?.name ?? null, area?.fee ?? 0)
      if (b.collect && await prize(r)) {
        const { did } = await S.addDiner(ctx, { id: vid, guests: 99 }, b.name.slice(0, 24))
        await db.run('INSERT INTO members(rid,phone,name) VALUES(?,?,?) ON CONFLICT DO NOTHING', r.id, b.phone, b.name)
        await db.run('UPDATE diners SET phone=? WHERE id=?', b.phone, did)
      }
      // Staff approve every takeaway, because anyone can send one without being in the room.
      await S.placeOrder(ctx, r, vid, b.items.map(i => ({ ...i, dinerId: null })), false)
      const sum = Number((await db.get('SELECT COALESCE(SUM(i.qty*i.price),0) n FROM items i JOIN orders o ON o.id=i.oid WHERE o.vid=?', vid))!.n)
      if (area && sum < area.min) throw new Fail(409, `The smallest order for ${area.name} is ${money(area.min, r.currency)}.`)
      return vid
    })
    await S.bump(ctx, r.id, vid, 'order')
    const row = await S.restaurantRow(ctx, r.id), sent = (await db.get('SELECT id FROM orders WHERE vid=?', vid))!
    alertOrder(ctx, row, sent.id, 'new')
    notify(ctx, async () => await takeawaySent(ctx, row, r, await byCode(code), await S.fullVisit(ctx, r, await S.getVisit(ctx, r.id, vid, false))))
    return c.json({ code })
  })

  app.get('/api/pickup/:code', async c => {
    const t = await byCode(c.req.param('code')), r = toRestaurant(await S.restaurantRow(ctx, t.rid)), v = await S.getVisit(ctx, r.id, t.vid, false), f = await S.fullVisit(ctx, r, v), order = f.orders[0]
    const status = t.cancelled ? 'cancelled' : order.status === 'declined' ? 'declined' : order.status === 'placed' ? 'sent' : v.closed ? 'collected' : order.items.some(i => i.status === 'cooking') ? 'cooking' : t.gone ? 'gone' : 'ready'
    // Nothing is billed before staff accept, so show what it will cost.
    const sum = order.items.reduce((n, i) => n + i.price * i.qty, 0), tax = Math.round(sum * r.settings.taxPct / 100), bill = status === 'sent' ? { ...f.bill, subtotal: sum, tax, fee: t.fee, total: sum + tax + t.fee } : f.bill
    const out: Pickup = { restaurant: pub(ctx, r), name: t.name, number: order.number, status, delivery: f.takeaway!.delivery && { address: f.takeaway!.delivery.address, driver: f.takeaway!.delivery.driverName }, pickupAt: t.pickup, asap: !!t.asap, startsAt: order.acceptedAt, order, bill, tz: r.settings.tz, now: Date.now(), tr: Object.fromEntries((await S.menuOf(ctx, r.id)).dishes.filter(d => order.items.some(i => i.dishId === d.id)).map(d => [d.id, d.tr])) }
    return c.json(out)
  })
  app.get('/api/pickup/:code/live', async c => stream(c, ['v:' + (await byCode(c.req.param('code'))).vid]))
  app.post('/api/pickup/:code/cancel', async c => {
    const t = await byCode(c.req.param('code')), r = toRestaurant(await S.restaurantRow(ctx, t.rid))
    await db.tx(async () => {
      if (!await db.run("UPDATE orders SET status='declined' WHERE vid=? AND status='placed'", t.vid)) throw new Fail(409, 'The kitchen already has this order. Please call the restaurant.')
      await db.run('UPDATE takeaway SET cancelled=1 WHERE vid=?', t.vid)
      await S.closeVisit(ctx, r, await S.getVisit(ctx, r.id, t.vid))
    })
    await S.bump(ctx, t.rid, t.vid)
    notify(ctx, async () => [await takeawayCancelled(ctx, r, t, await S.fullVisit(ctx, r, await S.getVisit(ctx, r.id, t.vid, false)))])
    return c.json({ ok: true })
  })
}
