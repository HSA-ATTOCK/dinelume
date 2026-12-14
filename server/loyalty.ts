import type { Hono } from 'hono'
import { z } from 'zod'
import { money, toMinor } from '../shared/money.ts'
import type { LoyaltyCard, LoyaltyJoin, Restaurant, Scanned } from '../shared/types.ts'
import { blockedReason, Fail, sha, token, toRestaurant, type Ctx, type Row } from './core.ts'
import { birthday, body, int, maybeEmail, phone, str, type Env } from './input.ts'
import * as S from './service.ts'
import { pub, type Kit } from './app.ts'
import type { Tools } from './owner.ts'

/** A second stamp this soon is almost always a double tap or the same guest scanned twice. */
const PAUSE = 10 * 60e3
const MANY = 'This number already has a card. Show this page at the counter, and the staff will open your card.'
export const cardTopic = (card: string) => 'm:' + sha(card).slice(0, 20)
/** Gives a member a card the first time one is needed. */
export async function cardFor(c: Ctx, rid: string, m: Row): Promise<string> {
  if (m.card) return m.card
  await c.db.run('UPDATE members SET card=? WHERE rid=? AND phone=? AND card IS NULL', token(), rid, m.phone)
  return (await c.db.get('SELECT card FROM members WHERE rid=? AND phone=?', rid, m.phone))!.card
}
const prizeOf = async (c: Ctx, r: Restaurant) => { const d = r.settings.rewardDishId && await c.db.get('SELECT * FROM dishes WHERE id=? AND rid=?', r.settings.rewardDishId, r.id); return d ? S.toDish(d) : null }
/** A phone number is not a secret, so it never opens a card that exists already. Only the card's own address does, or the staff. */
export async function newCard(c: Ctx, rid: string, b: { phone: string; name: string; email?: string; news?: boolean }): Promise<string | null> {
  const card = token()
  return await c.db.run('INSERT INTO members(rid,phone,name,card,email,news) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', rid, b.phone, b.name, card, b.email || null, b.email && b.news ? 1 : 0) ? card : null
}

export function loyaltyRoutes(app: Hono<Env>, { ctx, ip, stream }: Kit) {
  const { db, limit } = ctx
  const shop = async (slug: string) => { const r = await db.get('SELECT * FROM restaurants WHERE slug=?', slug); if (!r) throw new Fail(404, 'We could not find that restaurant.'); return toRestaurant(r) }
  const mine = async (card: string) => { const m = await db.get('SELECT * FROM members WHERE card=?', card); if (!m) throw new Fail(404, 'This card is not known here.'); return m }

  app.get('/api/loyalty/:slug', async c => {
    const r = await shop(c.req.param('slug')), d = await prizeOf(ctx, r)
    const out: LoyaltyJoin = { restaurant: pub(ctx, r), reason: blockedReason(r) ? 'This restaurant is not open here right now.' : d ? null : 'This restaurant has no rewards right now.', mode: r.settings.rewardMode, need: S.rewardCost(r), dish: d }
    return c.json(out)
  })
  app.post('/api/loyalty/:slug', async c => {
    await limit.check('loyalty:' + ip(c), 30, 3600e3)
    const r = await shop(c.req.param('slug')); S.assertActive(r); if (!await prizeOf(ctx, r)) throw new Fail(409, 'This restaurant has no rewards right now.')
    const b = await body(c, z.object({ name: str(40, 1), phone, email: maybeEmail, news: z.boolean().default(false) })), card = await newCard(ctx, r.id, b)
    if (!card) throw new Fail(409, MANY)
    return c.json({ card })
  })
  app.get('/api/card/:card', async c => {
    const m = await mine(c.req.param('card')), r = toRestaurant(await S.restaurantRow(ctx, m.rid)), s = r.settings, now = Date.now()
    const out: LoyaltyCard = {
      restaurant: pub(ctx, r), name: m.name, phone: '•••' + m.phone.slice(-3), mode: s.rewardMode, have: m[S.balance(r)], need: S.rewardCost(r), dish: await prizeOf(ctx, r), visits: m.visits, lastAt: m.last,
      email: !!m.email, news: !!m.news, welcome: m.welcome && m.welcome > now && s.winbackPct ? { pct: s.winbackPct, until: m.welcome } : null,
      birthday: s.birthdayOn ? { pct: s.birthdayPct, known: !!m.birthday, on: S.canTreat(r, m, now) } : null,
    }
    return c.json(out)
  })
  app.get('/api/card/:card/live', async c => stream(c, [cardTopic((await mine(c.req.param('card'))).card)]))
  /** Lets the card sit on the phone's home screen under the restaurant's own name. */
  app.get('/api/card/:card/app', async c => {
    const m = await mine(c.req.param('card')), r = toRestaurant(await S.restaurantRow(ctx, m.rid)), at = '/c/' + m.card, name = r.name.slice(0, 40)
    return c.body(JSON.stringify({ id: at, name, short_name: name.slice(0, 14), start_url: at, scope: at, display: 'standalone', background_color: '#150c14', theme_color: '#150c14', icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) }), 200, { 'Content-Type': 'application/manifest+json' })
  })
  /** What guests may add themselves. A birthday can be given once, so nobody moves theirs to today. */
  app.post('/api/card/:card', async c => {
    await limit.check('loyalty:' + ip(c), 30, 3600e3)
    const b = await body(c, z.object({ email: maybeEmail, news: z.boolean().default(false), birthday: birthday.nullable().default(null) })), m = await mine(c.req.param('card'))
    await db.run('UPDATE members SET email=COALESCE(?,email),news=?,birthday=COALESCE(birthday,?) WHERE card=?', b.email || null, b.news && (b.email || m.email) ? 1 : 0, b.birthday, m.card)
    return c.json({ ok: true })
  })
}

/** What staff do at the counter: find a guest's card, add to it, or give the reward. */
export function scanRoutes(st: Hono<Env>, { ctx, active, floor }: Tools) {
  const { db, limit } = ctx
  const show = async (r: Restaurant, m: Row): Promise<Scanned> => ({ phone: m.phone, name: m.name, have: m[S.balance(r)], visits: m.visits, lastAt: m.last, stampedAt: m.stamped, card: await cardFor(ctx, r.id, m) })
  const byPhone = async (r: Restaurant, p: string) => { const m = await db.get('SELECT * FROM members WHERE rid=? AND phone=?', r.id, p); if (!m) throw new Fail(404, 'Nobody with this number has a card yet.'); return m }
  const tell = async (m: Row) => { if (m.card) await ctx.live.emit(cardTopic(m.card), 'state') }

  st.post('/scan', active, floor, async c => {
    await limit.check('scan:' + c.get('user').id, 300, 3600e3)
    const b = await body(c, z.object({ card: str(60, 1) }).or(z.object({ phone }))), r = c.get('r')
    if ('phone' in b) return c.json(await show(r, await byPhone(r, b.phone)))
    const m = await db.get('SELECT * FROM members WHERE card=? AND rid=?', b.card, r.id); if (!m) throw new Fail(404, 'This card belongs to another restaurant, or is no longer used.')
    return c.json(await show(r, m))
  })
  st.post('/scan/new', active, floor, async c => {
    const b = await body(c, z.object({ name: str(40, 1), phone })), r = c.get('r'); await newCard(ctx, r.id, b)
    return c.json(await show(r, await byPhone(r, b.phone)))
  })
  /** One stamp, or points for what was spent. Paid table bills add theirs by themselves. */
  st.post('/stamp', active, floor, async c => {
    const b = await body(c, z.object({ phone, amount: int(0, 1e11).default(0) })), r = c.get('r'), now = Date.now(), points = r.settings.rewardMode === 'points'
    if (!r.settings.rewardDishId) throw new Fail(409, 'Choose a reward under Settings first.')
    if (points && b.amount <= 0) throw new Fail(400, 'Enter what the guest paid.')
    const add = points ? Math.floor(b.amount / toMinor(1, r.currency) / 10) : 0
    if (points && !add) throw new Fail(400, `Points start at ${money(toMinor(10, r.currency), r.currency)}.`)
    if (!await db.run('UPDATE members SET stamps=stamps+1,points=points+?,visits=visits+1,spent=spent+?,last=?,stamped=? WHERE rid=? AND phone=? AND COALESCE(stamped,0)<=?', add, b.amount, now, now, r.id, b.phone, now - PAUSE)) {
      const m = await byPhone(r, b.phone), min = Math.floor((now - m.stamped) / 60e3)
      throw new Fail(409, `Already ${points ? 'counted' : 'stamped'} ${min < 1 ? 'just now' : min < 2 ? 'a minute ago' : `${min} minutes ago`}.`)
    }
    const m = await byPhone(r, b.phone); await tell(m)
    return c.json(await show(r, m))
  })
  st.post('/reward', active, floor, async c => {
    const b = await body(c, z.object({ phone })), r = c.get('r'), col = S.balance(r), need = S.rewardCost(r)
    if (!r.settings.rewardDishId) throw new Fail(409, 'Choose a reward under Settings first.')
    if (!await db.run(`UPDATE members SET ${col}=${col}-? WHERE rid=? AND phone=? AND ${col}>=?`, need, r.id, b.phone, need)) { await byPhone(r, b.phone); throw new Fail(409, 'This card is not full yet.') }
    const m = await byPhone(r, b.phone); await tell(m)
    return c.json(await show(r, m))
  })
}
