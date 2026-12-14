import { Hono, type Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { z } from 'zod'
import { blockedReason, checkPass, Fail, hashPass, sha, tidy, token, toRestaurant, type Ctx, type Row } from './core.ts'
import * as S from './service.ts'
import { createRestaurant, seedDemo } from './setup.ts'
import { notify } from './mail.ts'
import * as L from './letters.ts'
import { daily } from './daily.ts'
import type { Me, PublicRestaurant, Restaurant } from '../shared/types.ts'
import { body, currency, email, hex, key, password, phone, str, tz, type C, type Env } from './input.ts'
import { branchesOf } from './branches.ts'
import { bookingRoutes } from './booking.ts'
import { takeawayRoutes } from './takeaway.ts'
import { queueRoutes } from './queue.ts'
import { guestRoutes } from './guest.ts'
import { loyaltyRoutes } from './loyalty.ts'
import { waiterRoutes } from './waiter.ts'
import { staffRoutes } from './staff.ts'
import { platformRoutes } from './platform.ts'
import { siteRoutes } from './site.ts'

export interface Kit {
  ctx: Ctx; ip: (c: C) => string; cookie: (c: C, name: string, v: string, days: number) => void
  userOf: (c: C) => Promise<Row | undefined>; stream: (c: C, topics: string[], kinds?: string[]) => Promise<Response>
}
export const pub = (ctx: Ctx, r: Restaurant): PublicRestaurant => ({ slug: r.slug, name: r.name, tagline: r.tagline, color: r.color, currency: r.currency, logo: r.logo, address: r.settings.address, phone: r.settings.phone, open: r.settings.open, close: r.settings.close, closedDays: r.settings.closedDays, closedDates: r.settings.closedDates, queueOn: r.settings.queueOn, takeawayOn: r.settings.takeawayOn, deliveryOn: r.settings.deliveryOn && r.settings.areas.length > 0, google: r.settings.google, langs: r.settings.langs, emails: !!ctx.post && !r.demo, waiter: !!ctx.ai && r.settings.waiterOn })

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
  /** `rid` is the restaurant this device has open, and `home` the one the login belongs to. They differ for owners with several. */
  const userOf: Kit['userOf'] = async c => {
    const t = getCookie(c, 'staff'); if (!t) return
    const u = await db.get("SELECT u.*,o.rid AS other FROM sessions s JOIN users u ON u.id=s.uid LEFT JOIN owners o ON o.uid=u.id AND o.rid=s.rid AND u.role='owner' WHERE s.hash=? AND s.expires>?", sha(t), Date.now())
    return u && { ...u, home: u.rid, rid: u.other ?? u.rid }
  }

  /** Live updates carry only "something changed"; phones then fetch the latest state. */
  const stream: Kit['stream'] = async (c, topics, kinds) => live.stream(topics, (t, k) => !t.startsWith('r:') || !kinds || kinds.includes(k), c.req.header('last-event-id'))

  const me = async (u: Row): Promise<Me> => ({ id: u.id, name: u.name, email: u.email, role: u.role, restaurant: u.rid ? toRestaurant(await S.restaurantRow(ctx, u.rid)) : null, branches: await branchesOf(ctx, { home: u.rid, ...u }) })
  async function signIn(c: C, uid: string) {
    const t = token()
    await tidy(db)
    await db.run('INSERT INTO sessions(hash,uid,expires) VALUES(?,?,?)', sha(t), uid, Date.now() + 30 * 86400e3)
    cookie(c, 'staff', t, 30)
  }
  app.get('/api/me', async c => { const u = await userOf(c); return c.json({ me: u ? await me(u) : null, demo: ctx.demo, emails: !!ctx.post }) })
  /** Takes an owner to another of their restaurants, on this device. */
  app.post('/api/branch', async c => {
    const u = await userOf(c); if (!u) throw new Fail(401, 'Sign in first.')
    const b = await body(c, z.object({ id: key })), to = (await branchesOf(ctx, u)).find(x => x.id === b.id); if (!to) throw new Fail(404, 'That branch is not yours.')
    if (to.status === 'pending' || to.status === 'declined') throw new Fail(409, 'This branch has not been approved yet.')
    await db.run('UPDATE sessions SET rid=? WHERE hash=?', to.id === u.home ? null : to.id, sha(getCookie(c, 'staff')!))
    return c.json({ me: await me((await userOf(c))!) })
  })
  /** The link at the end of a birthday or welcome back email. */
  app.post('/api/stop/:token', async c => {
    await limit.check('stop:' + ip(c), 30, 3600e3)
    if (!await db.run('UPDATE members SET email=NULL,news=0 WHERE stop=?', c.req.param('token'))) throw new Fail(404, 'This link is not known.')
    return c.json({ ok: true })
  })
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
    const { uid, rid } = await createRestaurant(ctx, b, true)
    notify(ctx, () => L.signedUp(ctx, rid))
    await signIn(c, uid)
    return c.json({ me: await me((await db.get('SELECT * FROM users WHERE id=?', uid))!) })
  })
  app.post('/api/password', async c => {
    const u = await userOf(c); if (!u) throw new Fail(401, 'Sign in first.')
    if (u.email.endsWith('@demo.invalid')) throw new Fail(403, 'This is turned off in the demo.')
    const b = await body(c, z.object({ current: z.string().max(200), next: password }))
    await limit.check('pw:' + u.id, 8, 600e3)
    if (!checkPass(b.current, u.pass)) throw new Fail(401, 'Your current password is wrong.')
    await setPass(u, b.next); await signIn(c, u.id)
    return c.json({ ok: true })
  })
  const setPass = async (u: Row, next: string) => {
    await db.batch([['UPDATE users SET pass=? WHERE id=?', hashPass(next), u.id], ['DELETE FROM sessions WHERE uid=?', u.id], ['DELETE FROM resets WHERE uid=?', u.id]])
    notify(ctx, async () => [L.passwordChanged(ctx, u)])
  }
  app.post('/api/forgot', async c => {
    if (!ctx.post) throw new Fail(409, 'This site cannot send emails yet. Please contact us to reset your password.')
    await limit.check('forgot:' + ip(c), 10, 3600e3)
    const b = await body(c, z.object({ email }))
    await limit.check('forgot:' + b.email, 4, 3600e3)
    // The answer and its speed are the same for every address, so nobody can find out who has an account.
    notify(ctx, async () => { const u = await db.get('SELECT * FROM users WHERE email=?', b.email); return [u && !u.email.endsWith('.invalid') && await L.forgot(ctx, u)] })
    return c.json({ ok: true })
  })
  app.post('/api/reset', async c => {
    await limit.check('reset:' + ip(c), 20, 3600e3)
    const b = await body(c, z.object({ token: z.string().max(100), password }))
    const u = await db.get('SELECT u.* FROM resets r JOIN users u ON u.id=r.uid WHERE r.hash=? AND r.expires>?', sha(b.token), Date.now())
    // Taking the link out of use first means two people cannot both use it.
    if (!u || !await db.run('DELETE FROM resets WHERE hash=?', sha(b.token))) throw new Fail(409, 'This link has been used or is too old. Ask for a new one.')
    await setPass(u, b.password); await signIn(c, u.id)
    return c.json({ me: await me(u) })
  })
  /** The reminder round. Vercel calls it once a day; other servers run it by themselves. */
  app.get('/api/daily', async c => {
    const secret = process.env.CRON_SECRET
    if (secret && c.req.header('authorization') !== `Bearer ${secret}`) throw new Fail(401, 'Not allowed.')
    await limit.check('daily', 6, 3600e3)
    await daily(ctx)
    return c.json({ ok: true })
  })

  app.post('/api/demo', async c => {
    if (!ctx.demo) throw new Fail(404, 'The demo is turned off.')
    await limit.check('demo:' + ip(c), 60, 600e3)
    const b = await body(c, z.object({ role: z.enum(['guest', 'waiter', 'kitchen', 'driver', 'owner']) }))
    let r = await db.get('SELECT * FROM restaurants WHERE demo=1')
    if (!r || r.created < Date.now() - 2 * 3600e3) { const rid = await seedDemo(ctx, 2 * 3600e3); r = await S.restaurantRow(ctx, rid); await S.bump(ctx, rid) }
    if (b.role === 'guest') {
      const open = await S.openVisits(ctx, r.id), t = (await db.all('SELECT * FROM tables WHERE rid=? AND live=1', r.id)).filter(t => !open.some(v => S.hasTable(v, t.id)))
      if (!t.length) throw new Fail(409, 'Every demo table is taken right now. Try the staff view.')
      return c.json({ to: '/t/' + (t.find(x => x.label === '5') ?? t[0]).qr })
    }
    const who = () => db.get('SELECT id FROM users WHERE rid=? AND role=? ORDER BY seq', r.id, b.role)
    // A demo filled by an older version can lack somebody. Filling it again adds them.
    await signIn(c, (await who() ?? (await seedDemo(ctx), await who()))!.id)
    return c.json({ to: { waiter: '/app/floor', kitchen: '/app/kitchen', driver: '/app/deliveries', owner: '/app' }[b.role] })
  })

  const kit: Kit = { ctx, ip, cookie, userOf, stream }
  bookingRoutes(app, kit)
  queueRoutes(app, kit)
  takeawayRoutes(app, kit)
  guestRoutes(app, kit)
  loyaltyRoutes(app, kit)
  waiterRoutes(app, kit)
  staffRoutes(app, kit)
  platformRoutes(app, kit)
  siteRoutes(app, kit)
  app.all('/api/*', () => { throw new Fail(404, 'Not found.') })
  return app
}
export { blockedReason }
export type { Context }
