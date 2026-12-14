import type { Hono, MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { toMinor } from '../shared/money.ts'
import { dayIn, zonedToUtc } from '../shared/time.ts'
import type { Member, Translations } from '../shared/types.ts'
import type { ReplayDay } from '../shared/replay.ts'
import { Fail, id, type Ctx } from './core.ts'
import { birthday, body, date, key, lang, maybeEmail, method, phone, str, type C, type Env } from './input.ts'
import { cardCode, cardOf, spendCard } from './cards.ts'
import * as S from './service.ts'
import { notify } from './mail.ts'
import { alertStaff } from './push.ts'
import { onTheWay, receipt } from './letters.ts'

type Gate = MiddlewareHandler<Env>
/** What every group of staff routes is given. The gates say who may pass: `cooks` is everybody except drivers. */
export interface Tools { ctx: Ctx; boss: Gate; owner: Gate; active: Gate; floor: Gate; cooks: Gate; carry: Gate; noDemo: Gate; ip: (c: C) => string; done: (c: C, vid?: string | null, kind?: string) => Promise<Response> }
/** Takeaway handover, translations, customers and the day replay. */
export function ownerRoutes(st: Hono<Env>, { ctx, boss, active, floor, carry, done }: Tools) {
  const { db } = ctx

  /** Drivers only handle deliveries that are theirs, or nobody's yet. */
  const mine = async (c: C) => {
    const t = await db.get('SELECT * FROM takeaway WHERE vid=? AND rid=?', c.req.param('vid')!, c.get('rid')), u = c.get('user'); if (!t) throw new Fail(404, 'Order not found.')
    if (u.role === 'driver' && (!t.delivery || (t.driver && t.driver !== u.id))) throw new Fail(403, 'Somebody else is bringing this order.')
    return t
  }
  st.post('/takeaway/:vid/driver', active, floor, async c => {
    const b = await body(c, z.object({ uid: key.nullable() })), t = await mine(c); await S.getVisit(ctx, c.get('rid'), t.vid)
    if (!t.delivery) throw new Fail(409, 'The guest collects this order.')
    if (b.uid && !await db.get("SELECT 1 FROM users WHERE id=? AND rid=? AND role='driver'", b.uid, c.get('rid'))) throw new Fail(404, 'That driver is no longer on your team.')
    await db.run('UPDATE takeaway SET driver=? WHERE vid=?', b.uid, t.vid)
    if (b.uid && b.uid !== t.driver) alertStaff(ctx, c.get('rid'), ['driver'], () => ({ title: 'A delivery for you', body: `${t.name}, ${t.area ?? ''}`.replace(/, $/, ''), url: '/app/deliveries', tag: 'drive:' + t.vid }), b.uid)
    return done(c, t.vid)
  })
  /** The food has left the kitchen, or came back after a wrong press. */
  st.post('/takeaway/:vid/go', active, carry, async c => {
    const b = await body(c, z.object({ out: z.boolean() })), u = c.get('user'), r = c.get('r')
    const t = await db.tx(async () => {
      const t = await mine(c), f = await S.fullVisit(ctx, r, await S.getVisit(ctx, r.id, t.vid))
      if (!t.delivery) throw new Fail(409, 'The guest collects this order.')
      if (b.out && (f.orders[0]?.status !== 'accepted' || f.orders[0].items.some(i => i.status === 'cooking'))) throw new Fail(409, 'This order is not ready yet.')
      await db.run('UPDATE takeaway SET gone=?,driver=COALESCE(driver,?) WHERE vid=?', b.out ? Date.now() : null, u.role === 'driver' ? u.id : null, t.vid)
      return t
    })
    if (b.out) notify(ctx, async () => [onTheWay(ctx, c.get('row'), r, t, await S.fullVisit(ctx, r, await S.getVisit(ctx, r.id, t.vid, false)))])
    return done(c, t.vid)
  })
  st.post('/takeaway/:vid/collect', active, carry, async c => {
    const b = await body(c, z.object({ method, code: cardCode.optional() })), r = c.get('r')
    let open = false
    const v = await db.tx(async () => {
      const t = await mine(c), v = await S.getVisit(ctx, r.id, t.vid)
      const f = await S.fullVisit(ctx, r, v)
      if (!f.takeaway || f.orders[0]?.status !== 'accepted') throw new Fail(409, 'Accept this order first.')
      if (f.bill.remaining) {
        const g = b.method === 'gift' ? await cardOf(ctx, r, 'code', b.code ?? '') : null, pay = Math.min(f.bill.remaining, g?.rest ?? Infinity)
        if (g) await spendCard(ctx, r, g.id, pay)
        await db.run("INSERT INTO payments(id,rid,vid,amount,tip,method,status,created,uid,card) VALUES(?,?,?,?,0,?,'confirmed',?,?,?)", id(), r.id, v.id, pay, b.method, Date.now(), c.get('user').id, g?.id ?? null)
        // A gift card can cover a part. The rest is then paid another way.
        if (pay < f.bill.remaining) { open = true; return v }
      }
      await S.closeVisit(ctx, r, v); await S.awardPoints(ctx, r.id, v.id, f.bill.total, toMinor(1, r.currency))
      return v
    })
    if (open) return done(c, v.id)
    notify(ctx, async () => {
      const t = await db.get('SELECT email FROM takeaway WHERE vid=?', v.id)
      return [t?.email && receipt(ctx, c.get('row'), r, await S.fullVisit(ctx, r, await S.getVisit(ctx, r.id, v.id, false)), t.email, '', { key: 'receipt:' + v.id })]
    })
    return done(c, v.id)
  })

  const words = z.record(str(24, 1), z.object({ name: str(80).default(''), description: str(300).default('') }))
  st.post('/translate', boss, async c => {
    const b = await body(c, z.object({ lang, categories: words, dishes: words })), rid = c.get('rid')
    const put = (tr: Translations | undefined, w: { name: string; description: string }) => ({ ...tr, [b.lang]: { name: w.name || undefined, description: w.description || undefined } })
    await db.tx(async () => {
      for (const [k, w] of Object.entries(b.categories)) { const x = await db.get('SELECT tr FROM categories WHERE id=? AND rid=?', k, rid); if (x) await db.run('UPDATE categories SET tr=? WHERE id=?', JSON.stringify(put(x.tr ? JSON.parse(x.tr) : {}, w)), k) }
      for (const [k, w] of Object.entries(b.dishes)) { const x = await db.get('SELECT data FROM dishes WHERE id=? AND rid=?', k, rid); if (x) { const d = JSON.parse(x.data); await db.run('UPDATE dishes SET data=? WHERE id=?', JSON.stringify({ ...d, tr: put(d.tr, w) }), k) } }
    })
    return done(c, null, 'menu')
  })
  st.post('/langs', boss, async c => {
    const b = await body(c, z.object({ langs: z.array(lang).max(10) }))
    await db.run('UPDATE restaurants SET settings=? WHERE id=?', JSON.stringify({ ...c.get('r').settings, langs: [...new Set(b.langs)] }), c.get('rid'))
    return done(c, null, 'menu')
  })

  st.get('/members', boss, async c => c.json((await db.all('SELECT * FROM members WHERE rid=? ORDER BY last DESC NULLS LAST,seq DESC LIMIT 2000', c.get('rid'))).map((m): Member => ({ phone: m.phone, name: m.name, points: m.points, stamps: m.stamps, visits: m.visits, spent: m.spent, lastAt: m.last, email: m.email, birthday: m.birthday, news: !!m.news && !!m.email }))))
  st.post('/member', boss, async c => {
    const b = await body(c, z.object({ phone, name: str(60, 1), email: maybeEmail, birthday: birthday.nullable() })), rid = c.get('rid')
    await db.run('INSERT INTO members(rid,phone,name,email,birthday) VALUES(?,?,?,?,?) ON CONFLICT(rid,phone) DO UPDATE SET name=excluded.name,email=excluded.email,birthday=excluded.birthday', rid, b.phone, b.name, b.email || null, b.birthday)
    return c.json({ ok: true })
  })
  st.post('/member/delete', boss, async c => {
    const b = await body(c, z.object({ phone })), rid = c.get('rid')
    await db.tx(async () => {
      if (!await db.run('DELETE FROM members WHERE rid=? AND phone=?', rid, b.phone)) throw new Fail(404, 'That customer is already gone.')
      await db.run('UPDATE diners SET phone=NULL WHERE phone=? AND vid IN(SELECT id FROM visits WHERE rid=?)', b.phone, rid)
    })
    return c.json({ ok: true })
  })

  st.get('/replay', boss, async c => {
    const r = c.get('r'), tz = r.settings.tz, now = Date.now(), want = c.req.query('day')
    if (want !== undefined && (!date.safeParse(want).success || !Number.isFinite(Date.parse(want)))) throw new Fail(400, 'Choose a valid date.')
    // Without a chosen day, show the latest one with a real service in it.
    const count = new Map<string, number>()
    if (!want) for (const v of await db.all("SELECT opened FROM visits WHERE rid=? AND tids!='[]' AND opened>? ORDER BY opened DESC", r.id, now - 60 * 86400e3)) { const d = dayIn(v.opened, tz); count.set(d, (count.get(d) ?? 0) + 1) }
    const day = want ?? [...count].find(([, n]) => n >= 10)?.[0] ?? [...count][0]?.[0] ?? dayIn(now, tz)
    const start = zonedToUtc(day, '00:00', tz), next = zonedToUtc(dayIn(zonedToUtc(day, '12:00', tz) + 86400e3, tz), '00:00', tz), tail = next + 12 * 3600e3
    const visits = (await db.all("SELECT * FROM visits WHERE rid=? AND tids!='[]' AND opened>=? AND opened<? ORDER BY opened", r.id, start, next)).map(v => ({ id: v.id as string, tableIds: JSON.parse(v.tids) as string[], guests: v.guests as number, from: v.opened as number, to: v.closed as number | null }))
    const ids = new Set(visits.map(v => v.id)), first = visits[0]?.from ?? start, last = Math.max(first + 3600e3, ...visits.map(v => v.to ?? now)), q = 900e3
    const out: ReplayDay = {
      date: day, tz, from: Math.floor(first / q) * q, to: visits.some(v => !v.to) ? last : Math.ceil(last / q) * q, visits,
      orders: (await db.all("SELECT o.*, MAX(i.ready) ready, MAX(COALESCE(i.served,i.ready)) served, COUNT(*) FILTER (WHERE i.status='cooking') hot FROM orders o JOIN items i ON i.oid=o.id AND i.status!='cancelled' WHERE o.rid=? AND o.status='accepted' AND o.created>=? AND o.created<? GROUP BY o.id ORDER BY o.created", r.id, start, tail))
        .filter(o => ids.has(o.vid)).map(o => ({ visitId: o.vid, number: o.number, created: o.created, accepted: o.accepted, due: o.due, ready: o.hot ? null : o.ready, served: o.hot ? null : o.served })),
      calls: (await db.all('SELECT * FROM calls WHERE rid=? AND created>=? AND created<?', r.id, start, tail)).filter(x => ids.has(x.vid)).map(x => ({ visitId: x.vid, tableId: x.tid, kind: x.kind, from: x.created, to: x.done })),
      payments: (await db.all("SELECT vid,amount,created FROM payments WHERE rid=? AND status='confirmed' AND created>=? AND created<?", r.id, start, tail)).filter(p => ids.has(p.vid)).map(p => ({ at: p.created, amount: p.amount })),
    }
    return c.json(out)
  })
}
