import type { Hono } from 'hono'
import { z } from 'zod'
import { isOpenNow } from '../shared/hours.ts'
import type { QueueEntry, Restaurant } from '../shared/types.ts'
import { blockedReason, Fail, id, token, toRestaurant, type Ctx, type Row } from './core.ts'
import { body, int, maybeEmail, phone, str, type Env } from './input.ts'
import * as S from './service.ts'
import { alertHall } from './push.ts'
import { pub, type Kit } from './app.ts'

const HALF_DAY = 12 * 3600e3
const toEntry = (q: Row): QueueEntry => ({ id: q.id, name: q.name, phone: q.phone, party: q.party, status: q.status, createdAt: q.created, calledAt: q.called })
const rows = async (c: Ctx, rid: string) => c.db.all("SELECT * FROM queue WHERE rid=? AND status IN('waiting','called') AND created>? ORDER BY created,seq", rid, Date.now() - HALF_DAY)
export const queueOf = async (c: Ctx, rid: string) => (await rows(c, rid)).map(toEntry)
export const queueChanged = async (c: Ctx, rid: string, kind = 'state') => { await Promise.all([S.bump(c, rid, null, kind), c.live.emit('q:' + rid, 'state')]) }

export async function joinQueue(c: Ctx, rid: string, b: { name: string; phone: string; party: number; email: string }) {
  return await c.db.tx(async () => {
    const now = await rows(c, rid)
    if (now.length >= 100) throw new Fail(409, 'The queue is full right now. Please ask at the door.')
    if (b.phone && now.some(q => q.phone === b.phone)) throw new Fail(409, 'This phone number is already in the queue.')
    const code = token().slice(0, 16)
    await c.db.run("INSERT INTO queue(id,rid,code,name,phone,party,status,created,email) VALUES(?,?,?,?,?,?,'waiting',?,?)", id(), rid, code, b.name, b.phone, b.party, Date.now(), b.email || null)
    return code
  })
}

/** Minutes until a fitting table should free up, from how long this restaurant's own visits last. Null until there is enough history. */
export async function waitFor(c: Ctx, r: Restaurant, row: Row, party: number, ahead: number): Promise<number | null> {
  const now = Date.now(), h = (await c.db.get("SELECT AVG(closed-opened) a, COUNT(*) n FROM visits WHERE rid=? AND tids!='[]' AND closed>? AND closed-opened BETWEEN 600000 AND 14400000", r.id, now - 30 * 86400e3))!
  if (h.n < 10) return null
  const open = (await S.openVisits(c, r.id)).map(v => ({ tids: JSON.parse(v.tids) as string[], opened: v.opened as number }))
  const booked = await S.bookedTables(c, r.id, now, now + h.a)
  const free = S.planOf(row).tables.filter(t => t.seats >= party).map(t => {
    const v = open.find(v => v.tids.includes(t.id))
    if (v) return Math.max(5 * 60e3, h.a - (now - v.opened))
    return booked.has(t.id) ? h.a : 0
  }).sort((a, b) => a - b)
  if (!free.length) return null
  const ms = free[ahead % free.length] + Math.floor(ahead / free.length) * h.a
  return Math.ceil(ms / 300e3) * 5
}

export function queueRoutes(app: Hono<Env>, { ctx, ip, stream }: Kit) {
  const { db, limit } = ctx
  const bySlug = async (s: string) => { const r = await db.get('SELECT * FROM restaurants WHERE slug=?', s); if (!r) throw new Fail(404, 'We could not find that restaurant.'); return r }
  const byCode = async (code: string) => { const q = await db.get('SELECT * FROM queue WHERE code=?', code); if (!q) throw new Fail(404, 'We could not find your place in the queue.'); return q }
  const shut = (r: Restaurant) => blockedReason(r) || !r.settings.queueOn ? 'This restaurant is not using the online queue. Please ask at the door.' : !r.demo && !isOpenNow(r.settings, Date.now()) ? 'The queue opens when the restaurant does.' : null

  app.get('/api/queue/:slug', async c => {
    const row = await bySlug(c.req.param('slug')), r = toRestaurant(row), reason = shut(r)
    return c.json({ restaurant: pub(ctx, r), reason, waiting: reason ? 0 : (await rows(ctx, r.id)).length })
  })
  app.post('/api/queue/:slug', async c => {
    await limit.check('queue:' + ip(c), 20, 3600e3)
    const r = toRestaurant(await bySlug(c.req.param('slug'))), reason = shut(r); if (reason) throw new Fail(409, reason)
    const b = await body(c, z.object({ name: str(40, 1), phone, party: int(1, 30), email: maybeEmail })), code = await joinQueue(ctx, r.id, b)
    await queueChanged(ctx, r.id, 'queue')
    alertHall(ctx, r.id, { title: 'Somebody joined the queue', body: `${b.name}, ${b.party} ${b.party === 1 ? 'guest' : 'guests'}`, url: '/app/floor', tag: 'queue:' + code })
    return c.json({ code })
  })
  app.get('/api/wait/:code', async c => {
    const q = await byCode(c.req.param('code')), row = await S.restaurantRow(ctx, q.rid), r = toRestaurant(row), line = await rows(ctx, q.rid), at = line.findIndex(x => x.id === q.id)
    const status = at < 0 && ['waiting', 'called'].includes(q.status) ? 'left' : q.status, ahead = line.slice(0, Math.max(0, at)).filter(x => x.status === 'waiting').length
    return c.json({ restaurant: pub(ctx, r), name: q.name, party: q.party, status, ahead, minutes: status === 'waiting' ? await waitFor(ctx, r, row, q.party, ahead) : null, calledAt: q.called, now: Date.now() })
  })
  app.get('/api/wait/:code/live', async c => stream(c, ['q:' + (await byCode(c.req.param('code'))).rid]))
  app.post('/api/wait/:code/leave', async c => {
    const q = await byCode(c.req.param('code'))
    if (!await db.run("UPDATE queue SET status='left' WHERE id=? AND status IN('waiting','called')", q.id)) throw new Fail(409, 'You are no longer in the queue.')
    await queueChanged(ctx, q.rid)
    return c.json({ ok: true })
  })
}
