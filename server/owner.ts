import type { Hono, MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { toMinor } from '../shared/money.ts'
import { dayIn, zonedToUtc } from '../shared/time.ts'
import type { Member, Translations } from '../shared/types.ts'
import type { ReplayDay } from '../shared/replay.ts'
import { Fail, id, type Ctx } from './core.ts'
import { body, date, lang, method, phone, str, type C, type Env } from './input.ts'
import * as S from './service.ts'
import { notify } from './mail.ts'
import { receipt } from './letters.ts'

type Gate = (c: C, next: () => Promise<void>) => Promise<void>
interface Tools { ctx: Ctx; boss: Gate; active: Gate; floor: Gate; done: (c: C, vid?: string | null, kind?: string) => Promise<Response> }
/** Takeaway handover, translations, customers and the day replay. */
export function ownerRoutes(st: Hono<Env>, { ctx, done, ...gates }: Tools) {
  const { db } = ctx, boss = gates.boss as MiddlewareHandler<Env>, active = gates.active as MiddlewareHandler<Env>, floor = gates.floor as MiddlewareHandler<Env>

  st.post('/takeaway/:vid/collect', active, floor, async c => {
    const b = await body(c, z.object({ method })), r = c.get('r')
    const v = await db.tx(async () => {
      const v = await S.getVisit(ctx, r.id, c.req.param('vid')!)
      const f = await S.fullVisit(ctx, r, v)
      if (!f.takeaway || f.orders[0]?.status !== 'accepted') throw new Fail(409, 'Accept this order first.')
      if (f.bill.remaining) await db.run("INSERT INTO payments(id,rid,vid,amount,tip,method,status,created) VALUES(?,?,?,?,0,?,'confirmed',?)", id(), r.id, v.id, f.bill.remaining, b.method, Date.now())
      await S.closeVisit(ctx, r, v); await S.awardPoints(ctx, r.id, v.id, f.bill.total, toMinor(1, r.currency))
      return v
    })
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

  st.get('/members', boss, async c => c.json((await db.all('SELECT * FROM members WHERE rid=? ORDER BY last DESC NULLS LAST,seq DESC LIMIT 2000', c.get('rid'))).map((m): Member => ({ phone: m.phone, name: m.name, points: m.points, stamps: m.stamps, visits: m.visits, spent: m.spent, lastAt: m.last }))))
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
