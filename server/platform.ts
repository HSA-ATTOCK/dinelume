import { Hono } from 'hono'
import { z } from 'zod'
import { BRAND, TRIAL_DAYS } from '../shared/config.ts'
import { Fail, id, toRestaurant } from './core.ts'
import { body, currency, email, int, password, str, tz, type Env } from './input.ts'
import * as S from './service.ts'
import { createRestaurant, seedDemo } from './setup.ts'
import { siteOf } from './site.ts'
import { notify, why } from './mail.ts'
import * as L from './letters.ts'
import { sellerBilling } from './billing.ts'
import type { Kit } from './app.ts'

const contact = str(120).refine(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || /^[+()\d\s.-]+$/.test(s) && s.replace(/\D/g, '').length >= 7, 'Enter a phone number or an email address we can reach you on.')

export function platformRoutes(app: Hono<Env>, { ctx, ip, userOf }: Kit) {
  const { db } = ctx, p = new Hono<Env>()
  p.use('*', async (c, next) => { if ((await userOf(c))?.role !== 'platform') throw new Fail(401, 'Sign in with the platform login.'); await next() })
  p.get('/restaurants', async c => c.json((await db.all(`SELECT r.*, (SELECT COUNT(*) FROM tables WHERE rid=r.id AND live=1) tables, (SELECT COUNT(*) FROM orders WHERE rid=r.id AND created>?) orders,
    (SELECT email FROM users WHERE role='owner' AND (rid=r.id OR id IN(SELECT uid FROM owners WHERE rid=r.id)) ORDER BY seq LIMIT 1) AS owner, (SELECT name FROM users WHERE role='owner' AND (rid=r.id OR id IN(SELECT uid FROM owners WHERE rid=r.id)) ORDER BY seq LIMIT 1) AS owner_name FROM restaurants r ORDER BY created DESC`, Date.now() - 7 * 86400e3))
    .map(r => ({ ...toRestaurant(r), tables: r.tables, orders7: r.orders, siteOn: siteOf(r).on, owner: r.owner, ownerName: r.owner_name, created: r.created, domain: r.domain, domainSeen: r.domain_seen, price: r.price, priceCur: r.price_cur, billNext: r.bill_next }))))
  p.post('/restaurants', async c => {
    const { rid } = await createRestaurant(ctx, await body(c, z.object({ name: str(60, 2), ownerName: str(60, 1), email, password, currency, tz, start: z.enum(['hall', 'cafe', 'blank']) })))
    notify(ctx, async () => [await L.added(ctx, rid)])
    return c.json({ ok: true })
  })
  // Both answers say whether they changed anything, so two admins cannot give two different ones without noticing.
  const answer = async (rid: string, from: string, sql: string, ...a: (string | number)[]) => {
    if (!await db.run(`UPDATE restaurants SET ${sql} WHERE id=? AND demo=0 AND status IN(${from})`, ...a, rid)) throw new Fail(409, 'Somebody has already answered this signup.')
    await S.bump(ctx, rid)
  }
  p.post('/restaurants/:id/approve', async c => { await answer(c.req.param('id'), "'pending','declined'", "status='trial',trial_ends=?", Date.now() + TRIAL_DAYS * 86400e3); notify(ctx, async () => [await L.approved(ctx, c.req.param('id'))]); return c.json({ ok: true }) })
  p.post('/restaurants/:id/decline', async c => { await answer(c.req.param('id'), "'pending'", "status='declined'"); notify(ctx, async () => [await L.declined(ctx, c.req.param('id'))]); return c.json({ ok: true }) })
  p.post('/restaurants/:id', async c => {
    const b = await body(c, z.object({ status: z.enum(['trial', 'active', 'paused']), extendDays: int(0, 365).default(0) })), r = await S.restaurantRow(ctx, c.req.param('id'))
    if (r.status === 'pending' || r.status === 'declined') throw new Fail(409, 'Approve this restaurant first.')
    await db.run('UPDATE restaurants SET status=?,trial_ends=? WHERE id=?', b.status, b.extendDays ? Math.max(Date.now(), r.trial_ends) + b.extendDays * 86400e3 : r.trial_ends, r.id)
    await S.bump(ctx, r.id)
    if (b.status !== r.status || (b.status === 'trial' && b.extendDays)) notify(ctx, async () => [await L.statusChanged(ctx, r.id, { status: r.status, trial_ends: r.trial_ends })])
    return c.json({ ok: true })
  })
  sellerBilling(p, ctx)
  p.get('/enquiries', async c => c.json(await db.all('SELECT id,restaurant,name,contact,tables,message,created FROM enquiries WHERE done IS NULL ORDER BY created DESC LIMIT 200')))
  p.post('/enquiries/:id/done', async c => { await db.run('UPDATE enquiries SET done=? WHERE id=?', Date.now(), c.req.param('id')); return c.json({ ok: true }) })
  p.get('/mails', async c => c.json({ on: !!ctx.post, list: await db.all('SELECT id,recipient,subject,created,sent,error FROM mails ORDER BY created DESC LIMIT 30') }))
  p.post('/mails/test', async c => {
    if (!ctx.post) throw new Fail(409, 'No mailbox is set up yet.')
    const { html, text, subject, to } = L.testLetter(ctx, (await userOf(c))!.email)
    await ctx.limit.check('mailtest', 10, 600e3)
    await ctx.post.send({ to, subject, html, text, from: BRAND, reply: null }).catch(e => { throw new Fail(409, why(e)) })
    return c.json({ to })
  })
  p.post('/demo/reset', async c => { await S.bump(ctx, await seedDemo(ctx)); return c.json({ ok: true }) })
  app.route('/api/platform', p)

  /** Restaurants ask about a price here, and the seller gets back to them. */
  app.post('/api/talk', async c => {
    await ctx.limit.check('talk:' + ip(c), 5, 3600e3)
    const b = await body(c, z.object({ restaurant: str(60, 2), name: str(60, 1), contact, tables: int(1, 999).nullable(), message: str(1000) }))
    await db.run('INSERT INTO enquiries(id,restaurant,name,contact,tables,message,created) VALUES(?,?,?,?,?,?,?)', id(), b.restaurant, b.name, b.contact, b.tables, b.message, Date.now())
    notify(ctx, () => L.asked(ctx, b))
    return c.json({ ok: true })
  })
}
