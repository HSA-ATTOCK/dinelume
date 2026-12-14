import type { Hono } from 'hono'
import { z } from 'zod'
import type { Restaurant } from '../shared/types.ts'
import type { FloorPlan } from '../shared/floor.ts'
import { isClosed } from '../shared/hours.ts'
import { dayIn, timeIn, zonedToUtc } from '../shared/time.ts'
import { blockedReason, Fail, id, token, toRestaurant, type Ctx, type Row } from './core.ts'
import { body, date, int, key, maybeEmail, phone, str, time, type Env } from './input.ts'
import * as S from './service.ts'
import { notify } from './mail.ts'
import { booked, bookingCancelled } from './letters.ts'
import { pub, type Kit } from './app.ts'

export const bookBody = z.object({ date, time, tableId: key, party: int(1, 30), name: str(60, 1), phone, email: maybeEmail, note: str(200).default('') })

function slot(r: Restaurant, d: string, t: string) {
  const starts = zonedToUtc(d, t, r.settings.tz)
  if (!Number.isFinite(starts)) throw new Fail(400, 'Choose a valid date.')
  if (starts < Date.now() - 300e3) throw new Fail(400, 'That time has passed. Choose a later one.')
  if (starts > Date.now() + 60 * 86400e3) throw new Fail(400, 'Bookings open 60 days ahead.')
  if (isClosed(r.settings, d)) throw new Fail(400, `${r.name} is closed on that day. Choose another one.`)
  if (t < r.settings.open || t >= r.settings.close) throw new Fail(400, `Open from ${r.settings.open} to ${r.settings.close}.`)
  return { starts, ends: starts + r.settings.bookingMinutes * 60e3 }
}
async function takenAt(ctx: Ctx, rid: string, plan: FloorPlan, s: { starts: number; ends: number }) {
  const now = Date.now()
  const booked = await S.bookedTables(ctx, rid, s.starts, s.ends), open = s.starts < now + 45 * 60e3 ? await S.openVisits(ctx, rid) : []
  return plan.tables.filter(t => booked.has(t.id) || open.some(v => S.hasTable(v, t.id))).map(t => t.id)
}
export async function makeBooking(ctx: Ctx, row: Row, b: z.infer<typeof bookBody>, byGuest = false) {
  const r = toRestaurant(row), plan = S.planOf(row), t = plan.tables.find(t => t.id === b.tableId)
  if (!t) throw new Fail(404, 'That table does not exist.')
  if (t.seats < b.party) throw new Fail(400, `Table ${t.label} seats ${t.seats}. Choose a larger one.`)
  const s = slot(r, b.date, b.time)
  const done = await ctx.db.tx(async () => {
    if ((await takenAt(ctx, r.id, plan, s)).includes(t.id)) throw new Fail(409, `Table ${t.label} was just taken for that time. Choose another.`)
    const code = token().slice(0, 12)
    await ctx.db.run("INSERT INTO bookings(id,rid,code,tid,name,phone,party,starts,ends,status,note,email) VALUES(?,?,?,?,?,?,?,?,?,'booked',?,?)", id(), r.id, code, t.id, b.name, b.phone, b.party, s.starts, s.ends, b.note, b.email || null)
    return { code, table: t.label }
  })
  notify(ctx, async () => await booked(ctx, row, r, (await ctx.db.get('SELECT * FROM bookings WHERE code=?', done.code))!, byGuest))
  return done
}

export function bookingRoutes(app: Hono<Env>, { ctx, ip }: Kit) {
  const { db, limit } = ctx
  const bySlug = async (s: string) => { const r = await db.get('SELECT * FROM restaurants WHERE slug=?', s); if (!r) throw new Fail(404, 'We could not find that restaurant.'); return r }
  const byCode = async (code: string) => { const b = await db.get('SELECT * FROM bookings WHERE code=?', code); if (!b) throw new Fail(404, 'Booking not found.'); return b }

  app.get('/api/book/:slug', async c => {
    const row = await bySlug(c.req.param('slug')), r = toRestaurant(row), q = c.req.query(), now = Date.now()
    const base = { restaurant: pub(ctx, r), plan: S.planOf(row), today: dayIn(now, r.settings.tz), nowTime: timeIn(now, r.settings.tz), closed: !!blockedReason(r), minutes: r.settings.bookingMinutes }
    if (!q.date || !q.time) return c.json({ ...base, taken: [] })
    if (!date.safeParse(q.date).success || !time.safeParse(q.time).success) throw new Fail(400, 'Choose a valid date and time.')
    return c.json({ ...base, taken: await takenAt(ctx, r.id, base.plan, slot(r, q.date, q.time)) })
  })
  app.post('/api/book/:slug', async c => {
    await limit.check('book:' + ip(c), 12, 3600e3)
    const row = await bySlug(c.req.param('slug')); S.assertActive(toRestaurant(row))
    const res = await makeBooking(ctx, row, await body(c, bookBody), true)
    await S.bump(ctx, row.id)
    return c.json(res)
  })
  app.get('/api/booking/:code', async c => {
    const b = await byCode(c.req.param('code')), r = toRestaurant(await S.restaurantRow(ctx, b.rid))
    return c.json({ restaurant: pub(ctx, r), booking: S.toBooking(b), table: (await db.get('SELECT label FROM tables WHERE rid=? AND id=?', b.rid, b.tid))?.label ?? '', date: dayIn(b.starts, r.settings.tz), time: timeIn(b.starts, r.settings.tz) })
  })
  app.post('/api/booking/:code/cancel', async c => {
    const b = await byCode(c.req.param('code'))
    if (!await db.run("UPDATE bookings SET status='cancelled' WHERE id=? AND status='booked'", b.id)) throw new Fail(409, 'This booking can no longer be changed.')
    notify(ctx, async () => { const row = await S.restaurantRow(ctx, b.rid); return await bookingCancelled(ctx, row, toRestaurant(row), b, true) })
    await S.bump(ctx, b.rid)
    return c.json({ ok: true })
  })
}
