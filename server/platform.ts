import { Hono } from 'hono'
import { z } from 'zod'
import { PLANS, type PlanId } from '../shared/config.ts'
import { Fail, toRestaurant } from './core.ts'
import { body, currency, email, int, password, str, tz, type Env } from './input.ts'
import * as S from './service.ts'
import { createRestaurant, seedDemo } from './setup.ts'
import { siteOf } from './site.ts'
import type { Kit } from './app.ts'

export function platformRoutes(app: Hono<Env>, { ctx, userOf }: Kit) {
  const { db } = ctx, p = new Hono<Env>()
  p.use('*', async (c, next) => { if ((await userOf(c))?.role !== 'platform') throw new Fail(401, 'Sign in with the platform login.'); await next() })
  p.get('/restaurants', async c => c.json((await db.all(`SELECT r.*, (SELECT COUNT(*) FROM tables WHERE rid=r.id AND live=1) tables, (SELECT COUNT(*) FROM orders WHERE rid=r.id AND created>?) orders,
    (SELECT email FROM users WHERE rid=r.id AND role='owner') owner FROM restaurants r ORDER BY created DESC`, Date.now() - 7 * 86400e3))
    .map(r => ({ ...toRestaurant(r), tables: r.tables, orders7: r.orders, siteOn: siteOf(r).on, owner: r.owner, created: r.created }))))
  p.post('/restaurants', async c => {
    await createRestaurant(ctx, await body(c, z.object({ name: str(60, 2), ownerName: str(60, 1), email, password, currency, tz, start: z.enum(['hall', 'cafe', 'blank']) })))
    return c.json({ ok: true })
  })
  p.post('/restaurants/:id', async c => {
    const b = await body(c, z.object({ plan: z.enum(Object.keys(PLANS) as [PlanId, ...PlanId[]]), status: z.enum(['trial', 'active', 'paused']), extendDays: int(0, 365).default(0) })), r = await S.restaurantRow(ctx, c.req.param('id'))
    await db.run('UPDATE restaurants SET plan=?,status=?,trial_ends=? WHERE id=?', b.plan, b.status, b.extendDays ? Math.max(Date.now(), r.trial_ends) + b.extendDays * 86400e3 : r.trial_ends, r.id)
    await S.bump(ctx, r.id)
    return c.json({ ok: true })
  })
  p.post('/demo/reset', async c => { await S.bump(ctx, await seedDemo(ctx)); return c.json({ ok: true }) })
  app.route('/api/platform', p)
}
