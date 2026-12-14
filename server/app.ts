import { Hono, type Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { z } from 'zod'
import { blockedReason, checkPass, Fail, hashPass, sha, tidy, token, toRestaurant, type Ctx, type Row } from './core.ts'
import * as S from './service.ts'
import { createRestaurant, seedDemo } from './setup.ts'
import type { Me, PublicRestaurant, Restaurant } from '../shared/types.ts'
import { body, currency, email, hex, password, phone, str, tz, type C, type Env } from './input.ts'
import { bookingRoutes } from './booking.ts'
import { takeawayRoutes } from './takeaway.ts'
import { queueRoutes } from './queue.ts'
import { guestRoutes } from './guest.ts'
import { staffRoutes } from './staff.ts'
import { platformRoutes } from './platform.ts'
import { siteRoutes } from './site.ts'

export interface Kit {
  ctx: Ctx; ip: (c: C) => string; cookie: (c: C, name: string, v: string, days: number) => void
  userOf: (c: C) => Promise<Row | undefined>; stream: (c: C, topics: string[], kinds?: string[]) => Promise<Response>
}
export const pub = (r: Restaurant): PublicRestaurant => ({ slug: r.slug, name: r.name, tagline: r.tagline, color: r.color, currency: r.currency, logo: r.logo, address: r.settings.address, phone: r.settings.phone, open: r.settings.open, close: r.settings.close, closedDays: r.settings.closedDays, closedDates: r.settings.closedDates, queueOn: r.settings.queueOn, takeawayOn: r.settings.takeawayOn, langs: r.settings.langs })

export function createApp(ctx: Ctx) {
  const { db, live, limit } = ctx
  const app = new Hono<Env>()
  const ip = (c: C): string => (ctx.trustProxy ? c.req.header('x-forwarded-for')?.split(',')[0].trim() : (c.env as any)?.incoming?.socket?.remoteAddress) ?? 'local'

  app.onError((e, c) => {
    if (e instanceof Fail) return c.json({ error: e.message }, e.status)
    console.error(e)
    return c.json({ error: 'Something broke on our side. Try again.' }, 500)
  })
  app.use('*', async (c, next) => {
    if (Number(c.req.header('content-length') ?? 0) > 4.4e6) throw new Fail(400, 'That file is too large.')
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      const o = c.req.header('origin')
      if (o && (!URL.canParse(o) || new URL(o).host !== c.req.header('host'))) throw new Fail(403, 'Blocked request from another site.')
    }
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    if (c.req.path.startsWith('/api')) c.header('Cache-Control', 'no-store')
  })
  const cookie: Kit['cookie'] = (c, name, v, days) => setCookie(c, name, v, { httpOnly: true, sameSite: 'Lax', secure: ctx.secure, path: '/', maxAge: days * 86400 })
  const userOf: Kit['userOf'] = async c => { const t = getCookie(c, 'staff'); return t ? await db.get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.hash=? AND s.expires>?', sha(t), Date.now()) : undefined }

  /** Live updates carry only "something changed"; phones then fetch the latest state. */
  const stream: Kit['stream'] = async (c, topics, kinds) => live.stream(topics, (t, k) => !t.startsWith('r:') || !kinds || kinds.includes(k), c.req.header('last-event-id'))

  const me = async (u: Row): Promise<Me> => ({ id: u.id, name: u.name, email: u.email, role: u.role, restaurant: u.rid ? toRestaurant(await S.restaurantRow(ctx, u.rid)) : null })
  async function signIn(c: C, uid: string) {
    const t = token()
    await tidy(db)
    await db.run('INSERT INTO sessions(hash,uid,expires) VALUES(?,?,?)', sha(t), uid, Date.now() + 30 * 86400e3)
    cookie(c, 'staff', t, 30)
  }
  app.get('/api/me', async c => { const u = await userOf(c); return c.json({ me: u ? await me(u) : null, demo: ctx.demo }) })
  const dummy = hashPass('nobody')
  app.post('/api/login', async c => {
    const b = await body(c, z.object({ email, password: z.string().max(200) })), k = `login:${ip(c)}:${b.email}`
    await limit.check(k, 8, 600e3); await limit.check('login:' + ip(c), 60, 600e3)
    const u = await db.get('SELECT * FROM users WHERE email=?', b.email)
    if (!checkPass(b.password, u?.pass ?? dummy) || !u) throw new Fail(401, 'Email or password is wrong.')
    await limit.clear(k); await signIn(c, u.id)
    return c.json({ me: await me(u) })
  })
  app.post('/api/logout', async c => { const t = getCookie(c, 'staff'); if (t) await db.run('DELETE FROM sessions WHERE hash=?', sha(t)); deleteCookie(c, 'staff', { path: '/' }); return c.json({ ok: true }) })
  app.post('/api/signup', async c => {
    await limit.check('signup:' + ip(c), 5, 3600e3)
    const b = await body(c, z.object({ name: str(60, 2), ownerName: str(60, 1), email, password, currency, tz, color: hex, phone, start: z.enum(['hall', 'cafe', 'blank']) }))
    const { uid } = await createRestaurant(ctx, b, true)
    await signIn(c, uid)
    return c.json({ me: await me((await db.get('SELECT * FROM users WHERE id=?', uid))!) })
  })
  app.post('/api/password', async c => {
    const u = await userOf(c); if (!u) throw new Fail(401, 'Sign in first.')
    if (u.email.endsWith('@demo.invalid')) throw new Fail(403, 'This is turned off in the demo.')
    const b = await body(c, z.object({ current: z.string().max(200), next: password }))
    await limit.check('pw:' + u.id, 8, 600e3)
    if (!checkPass(b.current, u.pass)) throw new Fail(401, 'Your current password is wrong.')
    await db.run('UPDATE users SET pass=? WHERE id=?', hashPass(b.next), u.id); await db.run('DELETE FROM sessions WHERE uid=?', u.id); await signIn(c, u.id)
    return c.json({ ok: true })
  })

  app.post('/api/demo', async c => {
    if (!ctx.demo) throw new Fail(404, 'The demo is turned off.')
    await limit.check('demo:' + ip(c), 60, 600e3)
    const b = await body(c, z.object({ role: z.enum(['guest', 'waiter', 'kitchen', 'owner']) }))
    let r = await db.get('SELECT * FROM restaurants WHERE demo=1')
    if (!r || r.created < Date.now() - 2 * 3600e3) { const rid = await seedDemo(ctx, 2 * 3600e3); r = await S.restaurantRow(ctx, rid); await S.bump(ctx, rid) }
    if (b.role === 'guest') {
      const open = await S.openVisits(ctx, r.id), t = (await db.all('SELECT * FROM tables WHERE rid=? AND live=1', r.id)).filter(t => !open.some(v => S.hasTable(v, t.id)))
      if (!t.length) throw new Fail(409, 'Every demo table is taken right now. Try the staff view.')
      return c.json({ to: '/t/' + (t.find(x => x.label === '5') ?? t[0]).qr })
    }
    await signIn(c, (await db.get('SELECT id FROM users WHERE rid=? AND role=? ORDER BY seq', r.id, b.role))!.id)
    return c.json({ to: { waiter: '/app/floor', kitchen: '/app/kitchen', owner: '/app' }[b.role] })
  })

  const kit: Kit = { ctx, ip, cookie, userOf, stream }
  bookingRoutes(app, kit)
  queueRoutes(app, kit)
  takeawayRoutes(app, kit)
  guestRoutes(app, kit)
  staffRoutes(app, kit)
  platformRoutes(app, kit)
  siteRoutes(app, kit)
  app.all('/api/*', () => { throw new Fail(404, 'Not found.') })
  return app
}
export { blockedReason }
export type { Context }
