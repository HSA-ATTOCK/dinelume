import type { Hono } from 'hono'
import { z } from 'zod'
import { MOST } from '../shared/config.ts'
import { BLANK_PLAN, CAFE_PLAN, SAMPLE_PLAN } from '../shared/floor.ts'
import { dayIn, zonedToUtc } from '../shared/time.ts'
import type { Branch, Dish, SetupStep } from '../shared/types.ts'
import { Fail, id, type Ctx, type Row } from './core.ts'
import { body, str, type Env } from './input.ts'
import type { Stmt } from './db.ts'
import { domainAsked, signedUp } from './letters.ts'
import { notify } from './mail.ts'
import { makePlace } from './setup.ts'
import { siteOf } from './site.ts'
import { TEAM } from './people.ts'
import type { Tools } from './owner.ts'

/** Every restaurant a person runs, oldest first. Only owners can have more than one. `home` is the one they signed up with. */
export const branchesOf = async (c: Ctx, u: Row): Promise<Branch[]> => u.role !== 'owner' ? [] : await c.db.all('SELECT id,name,slug,status FROM restaurants WHERE id=? OR id IN(SELECT rid FROM owners WHERE uid=?) ORDER BY created', u.home, u.id) as Branch[]

/** A web address as people type it: with https, a path or a dot at the end. */
export const host = z.string().trim().toLowerCase().transform(s => s.replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, '')).pipe(z.string().max(100).regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}|xn--[a-z0-9-]{2,50})$/, 'Enter an address such as myrestaurant.com.'))

/** More branches, the restaurant's own web address, and the list of things a new owner still has to do. */
export function branchRoutes(st: Hono<Env>, { ctx, boss, owner, active, noDemo }: Tools) {
  const { db } = ctx
  st.get('/branches', owner, async c => {
    const now = Date.now()
    return c.json(await Promise.all((await branchesOf(ctx, c.get('user'))).map(async b => {
      const r = (await db.get('SELECT settings,currency FROM restaurants WHERE id=?', b.id))!, start = zonedToUtc(dayIn(now, JSON.parse(r.settings).tz ?? 'UTC'), '00:00', JSON.parse(r.settings).tz ?? 'UTC')
      const n = (await db.get("SELECT (SELECT COALESCE(SUM(amount),0) FROM payments WHERE rid=? AND status='confirmed' AND created>=?) sales,(SELECT COUNT(*) FROM visits WHERE rid=? AND closed IS NULL) open", b.id, start, b.id))!
      return { ...b, currency: r.currency, sales: Number(n.sales), open: Number(n.open) }
    })))
  })
  /** A new branch is a restaurant of its own with the same owner. The seller approves it like any other. */
  st.post('/branches', owner, noDemo, active, async c => {
    const b = await body(c, z.object({ name: str(60, 2), menu: z.boolean().default(true), start: z.enum(['hall', 'cafe', 'blank']).default('cafe') })), from = c.get('row'), u = c.get('user'), was = c.get('r').settings
    const rid = await db.tx(async () => {
      if ((await branchesOf(ctx, u)).length >= MOST.branches) throw new Fail(400, `You can have up to ${MOST.branches} branches.`)
      const settings = { ...was, rewardDishId: null, address: '', google: '', deliveryOn: false, areas: [], happy: { ...was.happy, on: false, categories: [] } }
      const rid = await makePlace(ctx, { name: b.name, currency: from.currency, color: from.color, start: b.start, settings }, true, !b.menu)
      await db.batch([['UPDATE restaurants SET logo=?,tagline=? WHERE id=?', from.logo, from.tagline, rid], ['INSERT INTO owners(uid,rid) VALUES(?,?)', u.id, rid]])
      if (!b.menu) return rid
      const cats = await db.all('SELECT * FROM categories WHERE rid=? ORDER BY sort', from.id), dishes = await db.all('SELECT * FROM dishes WHERE rid=? ORDER BY sort,seq', from.id), to = new Map([...cats, ...dishes].map(x => [x.id as string, id()]))
      const moved = (x: string | null) => (x && to.get(x)) ?? null
      await db.batch([
        ...cats.map((x): Stmt => ['INSERT INTO categories(id,rid,name,sort,tr) VALUES(?,?,?,?,?)', to.get(x.id)!, rid, x.name, x.sort, x.tr]),
        ...dishes.map((x): Stmt => { const d = JSON.parse(x.data) as Dish; return ['INSERT INTO dishes(id,rid,cid,data,sort) VALUES(?,?,?,?,?)', to.get(x.id)!, rid, to.get(x.cid)!, JSON.stringify({ ...d, dealDishId: moved(d.dealDishId) }), x.sort] }),
        ['UPDATE restaurants SET settings=? WHERE id=?', JSON.stringify({ ...settings, rewardDishId: moved(was.rewardDishId) }), rid],
      ])
      return rid
    })
    notify(ctx, () => signedUp(ctx, rid))
    return c.json({ id: rid })
  })

  st.get('/domain', owner, async c => { const r = c.get('row'); return c.json({ domain: r.domain, seen: r.domain_seen }) })
  st.post('/domain', owner, noDemo, active, async c => {
    const b = await body(c, z.object({ domain: z.literal('').or(host) })), r = c.get('row'), d = b.domain || null
    if (d === r.domain) return c.json({ domain: d, seen: r.domain_seen })
    const us = new URL(ctx.site).hostname
    if (d && (d === us || d.endsWith('.' + us) || d.endsWith('.vercel.app'))) throw new Fail(400, 'Use an address that belongs to your restaurant.')
    if (d && await db.get('SELECT 1 FROM restaurants WHERE domain=?', d)) throw new Fail(409, 'Another restaurant already uses this address. Contact us if it is yours.')
    await db.run('UPDATE restaurants SET domain=?,domain_seen=NULL WHERE id=?', d, r.id)
    if (d) notify(ctx, () => domainAsked(ctx, r, d))
    return c.json({ domain: d, seen: null })
  })

  const ticks = (r: Row): { done: string[]; hidden: boolean } => ({ done: [], hidden: false, ...(r.setup ? JSON.parse(r.setup) : {}) })
  st.get('/setup', boss, async c => {
    const r = c.get('r'), row = c.get('row'), m = ticks(row), s = r.settings
    const n = (await db.get(`SELECT (SELECT COUNT(*) FROM dishes WHERE rid=?) dishes,(SELECT COUNT(*) FROM users WHERE ${TEAM}) team,(SELECT COUNT(*) FROM orders WHERE rid=?) orders`, r.id, r.id, r.id, r.id))!
    const step = (key: string, done: boolean): SetupStep => ({ key, done: done || m.done.includes(key) })
    return c.json({ hidden: m.hidden || r.demo, steps: [
      step('details', !!s.address && !!s.phone), step('menu', Number(n.dishes) >= 3), step('hall', ![SAMPLE_PLAN, CAFE_PLAN, BLANK_PLAN].some(p => JSON.stringify(p) === row.floor)),
      step('rules', false), step('codes', false), step('team', Number(n.team) > 1), step('order', Number(n.orders) > 0), step('site', siteOf(row).on), step('google', !!s.google),
    ] })
  })
  st.post('/setup', boss, async c => {
    const b = await body(c, z.object({ key: str(20, 1).optional(), done: z.boolean().default(true), hidden: z.boolean().optional() })), m = ticks(c.get('row'))
    await db.run('UPDATE restaurants SET setup=? WHERE id=?', JSON.stringify({ hidden: b.hidden ?? m.hidden, done: b.key ? [...m.done.filter(k => k !== b.key), ...b.done ? [b.key] : []].slice(-20) : m.done }), c.get('rid'))
    return c.json({ ok: true })
  })
}
