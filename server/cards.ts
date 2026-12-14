import { randomInt } from 'node:crypto'
import type { Hono } from 'hono'
import { z } from 'zod'
import { money } from '../shared/money.ts'
import type { GiftCard, Restaurant } from '../shared/types.ts'
import { Fail, id, type Ctx, type Row } from './core.ts'
import { body, int, key, maybeEmail, method, str, type Env } from './input.ts'
import { giftCard } from './letters.ts'
import { notify } from './mail.ts'
import * as S from './service.ts'
import type { Tools } from './owner.ts'

// No letters or digits that look alike, because people read these out.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const newCode = () => Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
export const showCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`
export const cardCode = z.string().transform(s => s.toUpperCase().replace(/[^A-Z0-9]/g, '')).pipe(z.string().length(10, 'A gift card code has 10 letters and digits.'))

/** A card that can be used now, or a plain reason why not. */
export async function cardOf(c: Ctx, r: Restaurant, where: 'code' | 'id', v: string): Promise<Row> {
  const g = await c.db.get(`SELECT * FROM cards WHERE rid=? AND ${where}=?`, r.id, v)
  if (!g || g.stopped) throw new Fail(404, 'This gift card code is not known here.')
  if (g.expires && g.expires < Date.now()) throw new Fail(409, 'This gift card has expired.')
  if (!g.rest) throw new Fail(409, 'This gift card is used up.')
  return g
}
/** Takes money off a card. Call it inside the transaction that records the payment. */
export async function spendCard(c: Ctx, r: Restaurant, cid: string, amount: number) {
  const g = await cardOf(c, r, 'id', cid)
  if (!await c.db.run('UPDATE cards SET rest=rest-? WHERE id=? AND rest>=?', amount, g.id, amount)) throw new Fail(409, `Only ${money(g.rest, r.currency)} is left on this gift card.`)
}
const toCard = (g: Row): GiftCard => ({ id: g.id, code: showCode(g.code), amount: g.amount, rest: g.rest, name: g.name, message: g.message, method: g.method, created: g.created, expires: g.expires, stopped: !!g.stopped })

export function cardRoutes(st: Hono<Env>, { ctx, boss, active, floor, done }: Tools) {
  const { db, limit } = ctx
  st.get('/cards', floor, async c => {
    const rid = c.get('rid')
    // Waiters sell cards and look one up by its code. Only managers see every code.
    const list = ['owner', 'manager'].includes(c.get('user').role) ? await db.all('SELECT * FROM cards WHERE rid=? ORDER BY seq DESC LIMIT 1000', rid) : []
    return c.json(list.map(toCard))
  })
  st.post('/cards', active, floor, async c => {
    const b = await body(c, z.object({ amount: int(1, 1e9), method: method.exclude(['gift']), name: str(60).default(''), message: str(160).default(''), months: int(0, 60).default(0), email: maybeEmail })), r = c.get('r')
    const g = await db.tx(async () => {
      let code = newCode(); while (await db.get('SELECT 1 FROM cards WHERE code=?', code)) code = newCode()
      const ends = new Date(); ends.setUTCMonth(ends.getUTCMonth() + b.months)
      const gid = id(); await db.run('INSERT INTO cards(id,rid,code,amount,rest,name,message,method,created,expires) VALUES(?,?,?,?,?,?,?,?,?,?)', gid, r.id, code, b.amount, b.amount, b.name, b.message, b.method, Date.now(), b.months ? ends.getTime() : null)
      return (await db.get('SELECT * FROM cards WHERE id=?', gid))!
    })
    if (b.email) notify(ctx, async () => [giftCard(ctx, c.get('row'), r, g, b.email)])
    return c.json(toCard(g))
  })
  st.post('/cards/check', floor, async c => {
    await limit.check(`card:${c.get('user').id}`, 60, 600e3)
    return c.json(toCard(await cardOf(ctx, c.get('r'), 'code', (await body(c, z.object({ code: cardCode }))).code)))
  })
  st.post('/cards/:id/stop', active, boss, async c => { if (!await db.run('UPDATE cards SET stopped=? WHERE id=? AND rid=? AND stopped IS NULL', Date.now(), c.req.param('id')!, c.get('rid'))) throw new Fail(409, 'This card is already stopped.'); return c.json({ ok: true }) })

  /** The discount our welcome back email promised. It works once. */
  st.post('/visit/:id/welcome', active, floor, async c => {
    const b = await body(c, z.object({ dinerId: key })), r = c.get('r'), now = Date.now()
    const v = await db.tx(async () => {
      const v = await S.getVisit(ctx, r.id, c.req.param('id')!)
      if (!r.settings.winbackPct || !await db.run('UPDATE members SET welcome=NULL WHERE rid=? AND welcome>? AND phone=(SELECT phone FROM diners WHERE id=? AND vid=?)', r.id, now, b.dinerId, v.id)) throw new Fail(409, 'This guest has no welcome back offer right now.')
      await db.run('UPDATE visits SET discount=GREATEST(discount,?) WHERE id=?', r.settings.winbackPct, v.id)
      return v
    })
    return done(c, v.id)
  })
  /** Staff give the birthday discount, after a look at something with a date of birth on it. */
  st.post('/visit/:id/birthday', active, floor, async c => {
    const b = await body(c, z.object({ dinerId: key })), r = c.get('r')
    const v = await db.tx(async () => {
      const v = await S.getVisit(ctx, r.id, c.req.param('id')!), m = await db.get('SELECT m.* FROM diners d JOIN members m ON m.rid=? AND m.phone=d.phone WHERE d.id=? AND d.vid=?', r.id, b.dinerId, v.id)
      if (!m || !S.canTreat(r, m, Date.now())) throw new Fail(409, 'This guest has no birthday offer right now.')
      await db.batch([['UPDATE visits SET discount=GREATEST(discount,?) WHERE id=?', r.settings.birthdayPct, v.id], ['UPDATE members SET treated=? WHERE rid=? AND phone=?', Date.now(), r.id, m.phone]])
      return v
    })
    return done(c, v.id)
  })
}
