import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import type { Ctx } from '../server/core.ts'
import { daily } from '../server/daily.ts'
import { deliver, openPost } from '../server/mail.ts'
import { ensurePlatform, seedDemo } from '../server/setup.ts'
import { dayIn } from '../shared/time.ts'
import { sent, settled, testCtx } from './ctx.ts'

let ctx: Ctx, stop: () => Promise<void>, app: ReturnType<typeof createApp>
class Client {
  jar = new Map<string, string>()
  async req(path: string, b?: unknown) {
    const res = await app.request('http://x/api' + path, { method: b === undefined ? 'GET' : 'POST', body: b === undefined ? undefined : JSON.stringify(b), headers: { 'content-type': 'application/json', host: 'x', cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ') } })
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); this.jar.set(k, v) }
    return { s: res.status as number, b: await res.json() as any }
  }
  async ok<T = any>(path: string, b?: unknown): Promise<T> { const r = await this.req(path, b); if (r.s !== 200) throw new Error(`${path} ${r.s} ${r.b.error}`); return r.b }
}
/** What has been sent since the last look, as "address: subject". */
const post = async () => { await settled(); return sent.splice(0) }
const heads = async () => (await post()).map(l => `${l.to}: ${l.subject}`).sort()
const OWNER = 'ann@example.com', ADMIN = 'me@example.com', GUEST = 'guest@example.com'
let owner: Client, admin: Client, rid: string, slug: string
const tomorrow = () => dayIn(Date.now() + 86400e3, 'UTC')
const booking = (x = {}) => ({ date: tomorrow(), time: '19:00', tableId: 't1', party: 2, name: 'Sara', phone: '5550002222', email: GUEST, ...x })
const tokenIn = (text: string) => /reset#([\w-]+)/.exec(text)![1]

beforeEach(async () => {
  ({ ctx, stop } = await testCtx()); app = createApp(ctx)
  await ensurePlatform(ctx, ADMIN, 'longenough')
  admin = new Client(); await admin.ok('/login', { email: ADMIN, password: 'longenough' })
  owner = new Client()
  const { me } = await owner.ok('/signup', { name: 'Olive Tree', ownerName: 'Ann', email: OWNER, password: 'longenough', currency: 'USD', tz: 'UTC', color: '#114422', phone: '5550001111', start: 'cafe' })
  rid = me.restaurant.id; slug = me.restaurant.slug
})
afterEach(() => stop())
const open = async () => { await admin.ok(`/platform/restaurants/${rid}/approve`, {}); await post() }

describe('emails about an account', () => {
  it('follow a signup from start to finish', async () => {
    expect(await heads()).toEqual([`${OWNER}: We have received your DineLume signup`, `${ADMIN}: New signup: Olive Tree`])
    await admin.ok(`/platform/restaurants/${rid}/decline`, {})
    expect(await heads()).toEqual([`${OWNER}: About your DineLume signup`])
    await admin.ok(`/platform/restaurants/${rid}/approve`, {})
    const [l] = await post(); expect(l.subject).toBe('Olive Tree is approved'); expect(l.text).toContain('https://x.test/app')
    await admin.ok(`/platform/restaurants/${rid}`, { status: 'active' }); expect(await heads()).toEqual([`${OWNER}: Olive Tree is active`])
    await admin.ok(`/platform/restaurants/${rid}`, { status: 'active' }); expect(await heads()).toEqual([])
    await admin.ok(`/platform/restaurants/${rid}`, { status: 'paused' }); expect(await heads()).toEqual([`${OWNER}: Olive Tree is paused`])
  })
  it('let somebody choose a new password once, and only with the link', async () => {
    await post()
    const c = new Client(); await c.ok('/forgot', { email: OWNER.toUpperCase() })
    const [l] = await post(), token = tokenIn(l.text); expect(l.to).toBe(OWNER); expect(l.html).toContain(token)
    expect((await ctx.db.get('SELECT hash FROM resets'))!.hash).not.toContain(token)
    expect((await ctx.db.all("SELECT 1 FROM mails WHERE html!='' OR text!=''"))).toHaveLength(0)
    expect((await c.req('/reset', { token: 'x' + token, password: 'another-one' })).s).toBe(409)
    expect((await c.req('/reset', { token, password: 'short' })).s).toBe(400)
    await c.ok('/reset', { token, password: 'another-one' })
    expect((await c.ok('/me')).me.email).toBe(OWNER); expect((await owner.ok('/me')).me).toBeNull()
    expect(await heads()).toEqual([`${OWNER}: Your DineLume password was changed`])
    expect((await c.req('/reset', { token, password: 'third-one-now' })).s).toBe(409)
    await new Client().ok('/login', { email: OWNER, password: 'another-one' })
  })
  it('do not say whether an address has an account', async () => {
    await post()
    const c = new Client(), yes = await c.req('/forgot', { email: OWNER }), no = await c.req('/forgot', { email: 'nobody@example.com' })
    expect(no).toEqual(yes); expect(await heads()).toHaveLength(1)
  })
  it('refuse an old link', async () => {
    await post(); await new Client().ok('/forgot', { email: OWNER }); const [l] = await post()
    await ctx.db.run('UPDATE resets SET expires=?', Date.now() - 1)
    expect((await new Client().req('/reset', { token: tokenIn(l.text), password: 'another-one' })).s).toBe(409)
  })
  it('welcome a new person on the team and a restaurant the admin adds', async () => {
    await open()
    await owner.ok('/staff/team', { name: 'Bo', email: 'bo@example.com', password: 'longenough', role: 'waiter' })
    const [l] = await post(); expect(l.to).toBe('bo@example.com'); expect(l.text).not.toContain('longenough')
    const bo = new Client(); await bo.ok('/reset', { token: tokenIn(l.text), password: 'my-own-choice' }); expect((await bo.ok('/me')).me.role).toBe('waiter'); await post()
    await admin.ok('/platform/restaurants', { name: 'Fig House', ownerName: 'Cy', email: 'cy@example.com', password: 'longenough', currency: 'USD', tz: 'UTC', start: 'cafe' })
    expect(await heads()).toEqual(['cy@example.com: Fig House is ready on DineLume'])
  })
  it('pass on a message from the home page, and answer it', async () => {
    await post()
    await new Client().ok('/talk', { restaurant: 'Blue Door', name: 'Di', contact: 'di@example.com', tables: 9, message: 'How much <b>is</b> it?' })
    const l = await post(), mine = l.find(x => x.to === ADMIN)!
    expect(l.map(x => x.to).sort()).toEqual(['di@example.com', ADMIN]); expect(mine.reply).toBe('di@example.com'); expect(mine.html).not.toContain('<b>is</b>')
    expect(l.find(x => x.to !== ADMIN)!.text).not.toContain('How much')
  })
})

describe('emails about a meal', () => {
  it('confirm, remind and cancel a booking', async () => {
    await open()
    const { code } = await new Client().ok('/book/' + slug, booking())
    const l = await post(), g = l.find(x => x.to === GUEST)!
    expect(l.map(x => x.to).sort()).toEqual([OWNER, GUEST]); expect(g.from).toBe('Olive Tree'); expect(g.text).toContain('19:00'); expect(g.text).toContain(`https://x.test/booking/${code}`); expect(g.text).not.toContain(OWNER)
    await ctx.db.run('UPDATE bookings SET starts=?,ends=?', Date.now() + 20 * 3600e3, Date.now() + 21 * 3600e3)
    await daily(ctx); expect(await heads()).toEqual([]) // booked a moment ago
    await ctx.db.run('UPDATE mails SET created=?', Date.now() - 7 * 3600e3)
    await daily(ctx); await daily(ctx)
    const r = await heads(); expect(r).toHaveLength(1); expect(r[0]).toMatch(/^guest@example.com: See you (today|tomorrow) at Olive Tree$/)
    await new Client().ok(`/booking/${code}/cancel`, {}); expect((await post()).map(x => x.to).sort()).toEqual([OWNER, GUEST])
    await daily(ctx); expect(await heads()).toEqual([])
  })
  it('tell the guest when the restaurant cancels, and stay quiet without an address', async () => {
    await open()
    await owner.ok('/staff/booking', booking()); expect((await post()).map(x => x.to)).toEqual([GUEST])
    const b = (await owner.ok('/staff/state')).bookings[0]; expect(b.email).toBe(GUEST)
    await owner.ok('/staff/booking/' + b.id, { status: 'cancelled' }); expect((await post())[0].text).toContain('had to cancel')
    await new Client().ok('/book/' + slug, booking({ email: '', time: '20:30' })); expect((await post()).map(x => x.to)).toEqual([OWNER])
    expect((await new Client().req('/book/' + slug, booking({ email: 'nonsense', time: '15:00' }))).s).toBe(400)
  })
  it('go where the owner wants them, or nowhere', async () => {
    await open()
    const s = (await owner.ok('/staff/state')).restaurant, save = (x: object) => owner.ok('/staff/settings', { name: s.name, tagline: s.tagline, color: s.color, currency: s.currency, logo: s.logo, settings: { ...s.settings, ...x } })
    await save({ alertEmail: 'desk@example.com' }); await new Client().ok('/book/' + slug, booking())
    const l = await post(); expect(l.map(x => x.to).sort()).toEqual(['desk@example.com', GUEST]); expect(l.find(x => x.to === GUEST)!.reply).toBe('desk@example.com')
    await save({ alerts: false }); await new Client().ok('/book/' + slug, booking({ time: '21:00' })); expect((await post()).map(x => x.to)).toEqual([GUEST])
  })
  it('follow a takeaway until it is collected', async () => {
    await open()
    const s = (await owner.ok('/staff/state')).restaurant, cat = (await owner.ok('/staff/menu')).categories[0].id
    const set = { ...s.settings, takeawayOn: true, open: '00:00', close: '23:59', taxPct: 10 }
    await owner.ok('/staff/settings', { name: s.name, tagline: '', color: s.color, currency: 'USD', logo: null, settings: set })
    for (const name of ['Soup', 'Bread']) await owner.ok('/staff/dish', { categoryId: cat, name, description: '', price: 500, station: 'Kitchen', spice: 0, allergens: [], veg: true, sizes: [], art: { kind: 'bowl', hue: 20 }, photo: null, prepMin: 10, dealDishId: null, dealPrice: null, popular: false })
    const menu = (await new Client().ok('/takeaway/' + slug)).menu.dishes, order = { name: 'Sara', phone: '5550002222', email: GUEST, pickup: null, items: menu.map((d: any) => ({ dishId: d.id, size: null, qty: 1 })) }
    const buy = async () => { const { code } = await new Client().ok('/takeaway/' + slug, order); return { code, v: (await owner.ok('/staff/state')).visits.find((v: any) => v.takeaway) } }
    const { v } = await buy(); let l = await post()
    expect(l.map(x => x.to).sort()).toEqual([OWNER, GUEST]); for (const x of l) expect(x.text).toContain('Total: $11')
    await owner.ok(`/staff/order/${v.orders[0].id}/accept`, {}); expect(await heads()).toEqual([`${GUEST}: Olive Tree confirmed your order ${v.orders[0].number}`])
    const [a, b] = v.orders[0].items
    await owner.ok('/staff/item/' + a.id, { status: 'ready' }); expect(await heads()).toEqual([])
    await owner.ok('/staff/item/' + b.id, { status: 'ready' }); expect(await heads()).toEqual([`${GUEST}: Your order at Olive Tree is ready`])
    await owner.ok('/staff/item/' + b.id, { status: 'cooking' }); await owner.ok('/staff/item/' + b.id, { status: 'ready' }); expect(await heads()).toEqual([])
    await owner.ok(`/staff/takeaway/${v.id}/collect`, { method: 'cash' }); l = await post()
    expect(l.map(x => x.subject)).toEqual(['Your receipt from Olive Tree']); expect(l[0].text).toContain('Paid: $11')
    const two = await buy(); await post(); await owner.ok(`/staff/order/${two.v.orders[0].id}/decline`, {}); expect(await heads()).toEqual([`${GUEST}: Olive Tree could not take your order`])
    const three = await buy(); await post(); await new Client().ok(`/pickup/${three.code}/cancel`, {}); expect((await post()).map(x => x.to)).toEqual([OWNER])
  })
  it('call a waiting guest, send a receipt and report a low rating', async () => {
    await open()
    await owner.ok('/staff/queue', { name: 'Sara', phone: '', party: 2, email: GUEST })
    await owner.ok('/staff/queue/' + (await owner.ok('/staff/state')).queue[0].id, { status: 'called' }); expect(await heads()).toEqual([`${GUEST}: Your table at Olive Tree is ready`])
    const cat = (await owner.ok('/staff/menu')).categories[0].id
    await owner.ok('/staff/dish', { categoryId: cat, name: 'Soup', description: '', price: 500, station: 'Kitchen', spice: 0, allergens: [], veg: true, sizes: [], art: { kind: 'bowl', hue: 20 }, photo: null, prepMin: 10, dealDishId: null, dealPrice: null, popular: false })
    const g = new Client(), t = (await owner.ok('/staff/qr'))[0], dish = (await owner.ok('/staff/menu')).dishes[0].id
    await g.ok(`/table/${t.qr}/join`, { name: 'Sara' }); expect((await g.req('/guest/receipt', { email: GUEST })).s).toBe(409)
    const vid = (await g.ok('/guest/state')).visit.id
    await owner.ok(`/staff/visit/${vid}/order`, { items: [{ dishId: dish, size: null, qty: 2 }] })
    await g.ok('/guest/review', { stars: 2, text: 'Cold soup' }); expect((await post())[0]).toMatchObject({ to: OWNER, subject: 'A guest gave 2 stars' })
    await owner.ok(`/staff/visit/${vid}/pay`, { amount: 1000, tip: 100, method: 'cash' }); await owner.ok(`/staff/visit/${vid}/close`, {})
    await g.ok('/guest/receipt', { email: GUEST }); const [r] = await post()
    expect(r.text).toContain('2 × Soup: $10'); expect(r.text).toContain('Paid: $10, plus a tip of $1.')
  })
  it('never leave the demo', async () => {
    await post(); await seedDemo(ctx)
    const b = booking({ date: dayIn(Date.now() + 86400e3, 'Asia/Kolkata'), tableId: 't5' })
    expect((await new Client().ok('/book/anaar-house')).restaurant.emails).toBe(false)
    await new Client().ok('/book/anaar-house', b); expect(await heads()).toEqual([])
  })
})

describe('trials', () => {
  it('get one warning and one goodbye', async () => {
    await open(); await daily(ctx); expect(await heads()).toEqual([])
    await ctx.db.run('UPDATE restaurants SET trial_ends=?', Date.now() + 2 * 86400e3)
    await daily(ctx); await daily(ctx); const l = await heads(); expect(l).toHaveLength(2); expect(l.map(x => x.split(':')[0])).toEqual([OWNER, ADMIN])
    await ctx.db.run('UPDATE restaurants SET trial_ends=?', Date.now() - 3600e3)
    await daily(ctx); await daily(ctx); expect(await heads()).toEqual([`${OWNER}: Your free trial has ended`])
  })
})

describe('when things go wrong', () => {
  it('keeps the booking and tries the email again later', async () => {
    await open()
    const good = ctx.post!.send; ctx.post!.send = async () => { throw Object.assign(new Error('no'), { code: 'EAUTH' }) }
    await new Client().ok('/book/' + slug, booking()); expect(await heads()).toEqual([])
    const { list } = await admin.ok('/platform/mails'); expect(list[0].error).toContain('app password'); expect(JSON.stringify(list)).not.toContain('html')
    expect((await admin.req('/platform/mails/test', {})).b.error).toContain('app password')
    ctx.post!.send = good; await deliver(ctx); expect(await heads()).toEqual([])
    await ctx.db.run('UPDATE mails SET next=0'); await Promise.all([deliver(ctx), deliver(ctx)]); expect(await heads()).toHaveLength(2)
    await admin.ok('/platform/mails/test', {}); expect(await heads()).toEqual([`${ADMIN}: Your emails are working`])
  })
  it('works without a mailbox', async () => {
    await open(); ctx.post = null
    const info = await new Client().ok('/book/' + slug); expect(info.restaurant.emails).toBe(false)
    await new Client().ok('/book/' + slug, booking()); await daily(ctx); expect(await heads()).toEqual([])
    expect((await new Client().req('/forgot', { email: OWNER })).s).toBe(409)
    expect((await admin.ok('/platform/mails')).on).toBe(false)
  })
  it('cannot be used to flood or advertise to strangers', async () => {
    await open()
    const send = async (i: number) => { const r = await new Client().ok('/book/' + slug, booking({ name: 'Win at evil.com', date: dayIn(Date.now() + (2 + i) * 86400e3, 'UTC') })); await ctx.db.run('DELETE FROM limits'); return r }
    await send(0); const g = (await post()).find(x => x.to === GUEST)!; expect(g.text + g.html).not.toContain('evil.com')
    for (let i = 0; i < 16; i++) await ctx.limit.check('mail:' + GUEST, 99, 3600e3)
    await new Client().ok('/book/' + slug, booking({ date: dayIn(Date.now() + 30 * 86400e3, 'UTC') })); expect((await post()).map(x => x.to)).toEqual([OWNER])
  })
  it('needs both halves of a mailbox', () => {
    expect(openPost({})).toBeNull(); expect(openPost({ MAIL_USER: 'a@b.co' })).toBeNull(); expect(openPost({ MAIL_USER: 'resend', MAIL_PASSWORD: 'x', MAIL_HOST: 'smtp.resend.com' })).toBeNull()
    expect(openPost({ MAIL_USER: 'a@b.co', MAIL_PASSWORD: 'x' })).not.toBeNull()
  })
})
