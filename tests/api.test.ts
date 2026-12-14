import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import type { Ctx } from '../server/core.ts'
import { testCtx } from './ctx.ts'
import { ensurePlatform, seedDemo } from '../server/setup.ts'
import { siteHead } from '../server/site.ts'
import type { GuestState, StaffState } from '../shared/types.ts'
import { dayIn } from '../shared/time.ts'
import { momentAt, type ReplayDay } from '../shared/replay.ts'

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
const demo = async (role: string) => { const c = new Client(); await c.ok('/demo', { role }); return c }
const sit = async (qr: string, name: string) => { const c = new Client(); await c.ok(`${qr}/join`, { name }); return c }
const freeTable = async () => (await new Client().ok('/demo', { role: 'guest' })).to.replace('/t/', '/table/') as string

beforeEach(async () => {
  ({ ctx, stop } = await testCtx())
  await seedDemo(ctx); app = createApp(ctx)
})
afterEach(() => stop())
async function dinner() {
  const qr = await freeTable(), a = await sit(qr, 'Aman'), b = await sit(qr, 'Riya'), w = await demo('waiter')
  const menu = await a.ok('/guest/menu'), dish = (n: string) => menu.dishes.find((d: any) => d.name === n)
  return { qr, a, b, w, dish, state: () => a.ok<GuestState>('/guest/state'), floor: () => w.ok<StaffState>('/staff/state') }
}

/** Approves everybody who is waiting, for tests about something else. */
const letIn = () => ctx.db.run("UPDATE restaurants SET status='trial',trial_ends=? WHERE status='pending'", Date.now() + 86400e3)
/** The demo collects visits; this switches it to points. */
const usePoints = () => ctx.db.run("UPDATE restaurants SET settings=jsonb_set(settings::jsonb,'{rewardMode}','\"points\"')::text")

describe('a whole dinner', () => {
  it('runs from scan to review, and the split adds up', async () => {
    await usePoints()
    const { qr, a, b, w, dish, state, floor } = await dinner()
    expect((await floor()).tables.find(t => t.id === 't5')).toMatchObject({ tone: 'ordering', seated: 2 })
    await a.ok('/guest/cart', { dishId: dish('Paneer Makhani').id, size: 'Half', qty: 1 })
    await a.ok('/guest/cart', { dishId: dish('Mango Lassi').id, size: null, qty: 1, deal: true })
    await b.ok('/guest/cart', { dishId: dish('Garlic Naan').id, size: null, qty: 3 })
    expect((await state()).cart.map(c => c.price)).toEqual([32000, 9900, 7000])
    await b.ok('/guest/order', {})
    let s = await state()
    expect(s.cart).toHaveLength(0); expect(s.visit.bill.total).toBe(0)
    expect((await a.req('/guest/pay', { mode: 'full', tipPct: 0, method: 'cash' })).s).toBe(409)
    const oid = s.visit.orders[0].id
    await w.ok(`/staff/order/${oid}/accept`, {})
    expect((await w.req(`/staff/order/${oid}/accept`, {})).s).toBe(409)
    expect((await floor()).tables.find(t => t.id === 't5')!.tone).toBe('cooking')
    await (await demo('kitchen')).ok(`/staff/order/${oid}/items`, { from: 'cooking' })
    await w.ok(`/staff/order/${oid}/items`, { from: 'ready' })
    expect((await floor()).tables.find(t => t.id === 't5')!.tone).toBe('eating')
    s = await state()
    const total = s.visit.bill.total
    expect(total).toBe(Math.round(62900 * 1.05))
    await a.ok('/guest/pay', { mode: 'equal', tipPct: 10, method: 'cash' })
    await b.ok('/guest/pay', { mode: 'equal', tipPct: 0, method: 'card' })
    s = await state()
    expect(s.visit.payments.reduce((x, p) => x + p.amount, 0)).toBe(total)
    expect((await w.req(`/staff/visit/${s.visit.id}/close`, {})).s).toBe(409)
    for (const p of s.visit.payments) await w.ok(`/staff/payment/${p.id}/confirm`, {})
    await a.ok('/guest/member', { phone: '+91 98 7654 3210' })
    await w.ok(`/staff/visit/${s.visit.id}/close`, {})
    s = await state()
    expect(s.open).toBe(false); expect(s.rewards.points).toBe(66)
    await a.ok('/guest/review', { stars: 5 })
    expect((await a.req('/guest/cart', { dishId: dish('Garlic Naan').id, size: null, qty: 1 })).s).toBe(409)
    expect((await new Client().ok(qr)).diners).toEqual([])
  })
  it('never takes more than the bill', async () => {
    const { a, b, w, dish, state } = await dinner()
    await a.ok('/guest/cart', { dishId: dish('Dal Makhani').id, size: null, qty: 1 }); await a.ok('/guest/order', {})
    const v = (await state()).visit
    await w.ok(`/staff/order/${v.orders[0].id}/accept`, {})
    const r = await Promise.all([a, b].map(x => x.req('/guest/pay', { mode: 'full', tipPct: 0, method: 'cash' })))
    expect(r.map(x => x.s).sort()).toEqual([200, 409])
    expect((await w.req(`/staff/visit/${v.id}/pay`, { amount: 1, tip: 0, method: 'cash' })).s).toBe(409)
  })
  it('ignores prices sent by a phone and refuses a deal nobody offers', async () => {
    const { a, dish, state } = await dinner()
    await a.ok('/guest/cart', { dishId: dish('Garlic Naan').id, size: null, qty: 1, price: 1 })
    expect((await state()).cart[0].price).toBe(7000)
    expect((await a.req('/guest/cart', { dishId: dish('Garlic Naan').id, size: null, qty: 1, deal: true })).s).toBe(409)
  })
  it('merging keeps both tables, orders and guests', async () => {
    const { a, w, dish, state, floor } = await dinner()
    await a.ok('/guest/cart', { dishId: dish('Garlic Naan').id, size: null, qty: 1 }); await a.ok('/guest/order', {})
    const into = (await floor()).tables.find(t => t.id === 't4')!.visitId
    await w.ok(`/staff/visit/${into}/merge`, { tableId: 't5' })
    const s = await state()
    expect(s.visit.id).toBe(into); expect(s.tableLabel).toBe('4 + 5'); expect(s.visit.orders).toHaveLength(2); expect(s.visit.diners).toHaveLength(4)
  })
  it('a declined reward gives the points back', async () => {
    await usePoints()
    const { a, w, state } = await dinner()
    await a.ok('/guest/member', { phone: '9876543210' })
    await ctx.db.run('UPDATE members SET points=250')
    await a.ok('/guest/redeem', {})
    let s = await state()
    expect(s.rewards.points).toBe(50); expect((await a.req('/guest/redeem', {})).s).toBe(409)
    await w.ok(`/staff/order/${s.visit.orders[0].id}/decline`, {})
    s = await state()
    expect(s.rewards.points).toBe(250)
  })
})

describe('protection', () => {
  it('keeps restaurants apart', async () => {
    const o = new Client()
    await o.ok('/signup', { name: 'Other Place', ownerName: 'Z', email: 'z@z.com', password: 'longenough', currency: 'USD', tz: 'UTC', color: '#112233', phone: '+44 20 7946 0000', start: 'cafe' }); await letIn()
    const w = await demo('waiter'), f = await w.ok<StaffState>('/staff/state'), v = f.visits[0], ord = v.orders[0]
    for (const [p, b] of [[`/staff/visit/${v.id}/close`, { force: true }], [`/staff/item/${ord.items[0].id}`, { status: 'ready' }], [`/staff/order/${ord.id}/items`, { from: 'cooking' }], [`/staff/call/${f.calls[0].id}/done`, {}], [`/staff/visit/${v.id}/pay`, { amount: 1, tip: 0, method: 'cash' }]] as const)
      expect((await o.req(p, b)).s).toBe(404)
    expect((await o.ok<StaffState>('/staff/state')).visits).toHaveLength(0)
    const d = (await w.ok('/staff/menu')).dishes[0]
    await o.ok(`/staff/dish/${d.id}/delete`, {})
    expect((await w.ok('/staff/menu')).dishes.some((x: any) => x.id === d.id)).toBe(true)
  })
  it('limits each login to its job', async () => {
    const k = await demo('kitchen'), w = await demo('waiter')
    expect((await k.req('/staff/seat', { tableId: 't5', guests: 2 })).s).toBe(403)
    expect((await w.req('/staff/report')).s).toBe(403)
    expect((await w.req('/platform/restaurants')).s).toBe(401)
    expect((await new Client().req('/staff/state')).s).toBe(401)
    expect((await new Client().req('/guest/state')).s).toBe(401)
  })
  it('stops service when a subscription is paused but keeps the data readable', async () => {
    const w = await demo('waiter')
    await ctx.db.run("UPDATE restaurants SET status='paused'")
    const t = (await ctx.db.get("SELECT qr FROM tables WHERE id='t5'"))!
    expect((await new Client().req(`/table/${t.qr}/join`, { name: 'A' })).s).toBe(402)
    expect((await w.ok('/staff/state')).blocked).toBeTruthy()
    expect((await w.req('/staff/seat', { tableId: 't5', guests: 2 })).s).toBe(402)
  })
  it('blocks other sites and repeated password guesses', async () => {
    expect((await app.request('http://x/api/logout', { method: 'POST', headers: { origin: 'http://evil', host: 'x' } })).status).toBe(403)
    const c = new Client()
    let s = 0
    for (let i = 0; i < 9; i++) s = (await c.req('/login', { email: 'a@b.com', password: 'nope' })).s
    expect(s).toBe(429)
  })
})

describe('booking and map', () => {
  const tomorrow = () => dayIn(Date.now() + 86400e3, 'Asia/Kolkata')
  it('refuses the same table twice but allows the next slot', async () => {
    const c = new Client(), b = { date: tomorrow(), time: '19:00', tableId: 't5', party: 3, name: 'Ali', phone: '9876543210' }, at = '/book/anaar-house'
    const r = await c.ok(at, b)
    expect((await c.req(at, { ...b, time: '20:00' })).s).toBe(409)
    await c.ok(at, { ...b, time: '20:30' })
    expect((await c.ok(`${at}?date=${b.date}&time=19:30`)).taken).toContain('t5')
    await c.ok(`/booking/${r.code}/cancel`, {}); await c.ok(at, b)
    expect((await c.req(at, { ...b, tableId: 't4', party: 9 })).s).toBe(400)
    expect((await c.req(at, { ...b, date: '2020-01-01' })).s).toBe(400)
  })
  it('saves a map, keeps QR codes, and protects busy tables', async () => {
    const o = await demo('owner'), s = await o.ok<StaffState>('/staff/state'), before = await o.ok('/staff/qr'), p = structuredClone(s.plan)
    p.tables.find(t => t.id === 't5')!.label = 'VIP'; p.tables = p.tables.filter(t => t.id !== 't2')
    await o.ok('/staff/floor', p)
    const after = await o.ok('/staff/qr'), five = (l: any[]) => l.find(t => t.id === 't5')
    expect(five(after)).toMatchObject({ label: 'VIP', qr: five(before).qr }); expect(after).toHaveLength(11)
    for (const busy of ['t1', 't6']) expect((await o.req('/staff/floor', { ...p, tables: p.tables.filter(t => t.id !== busy) })).s).toBe(409)
    p.tables[0].label = p.tables[1].label
    expect((await o.req('/staff/floor', p)).s).toBe(400)
  })
  it('reports two weeks', async () => {
    const r = await (await demo('owner')).ok('/staff/report')
    expect(r.days).toHaveLength(14); expect(r.best.length).toBeGreaterThan(3)
    expect(r.days.reduce((s: number, d: any) => s + d.sales, 0)).toBeGreaterThan(0)
  })
})

describe('restaurant website', () => {
  const owner = async (n: string) => { const c = new Client(); await c.ok('/signup', { name: n, ownerName: 'Owner', email: `${n.toLowerCase().replace(/\W/g, '')}@test.invalid`, password: 'long-enough-1', currency: 'USD', tz: 'UTC', color: '#2f9c8f', phone: '5550003333', start: 'cafe' }); await letIn(); return { c, slug: (await c.ok('/me')).me.restaurant.slug as string } }
  it('stays private until published, then shows the menu but no private settings', async () => {
    const a = await owner('Blue Door'), b = await owner('Other Place'), anon = new Client(), site = await a.c.ok('/staff/site')
    expect((await anon.req('/site/' + a.slug)).s).toBe(404)
    expect((await b.c.req('/site/' + a.slug)).s).toBe(404)
    expect((await a.c.ok('/site/' + a.slug)).preview).toBe(true)
    const saved = await a.c.ok('/staff/site', { ...site, on: true, story: 'Hello', instagram: 'https://www.instagram.com/blue.door/', whatsapp: '+1 555 010 0199' })
    expect([saved.instagram, saved.whatsapp]).toEqual(['blue.door', '15550100199'])
    const page = await anon.ok('/site/' + a.slug)
    expect(page.site.story).toBe('Hello'); expect(JSON.stringify(page)).not.toMatch(/wifi|station|taxPct/i)
    expect((await b.c.ok('/staff/site')).story).toBe('')
  })
  it('refuses unsafe links and photos, and the public demo cannot be edited', async () => {
    const a = await owner('Blue Door'), site = await a.c.ok('/staff/site')
    for (const bad of [{ facebook: 'javascript:alert(1)' }, { facebook: 'https://evil.test/facebook.com/' }, { hero: 'https://evil.test/x.jpg' }, { instagram: '"><script>' }]) expect((await a.c.req('/staff/site', { ...site, ...bad })).s).toBe(400)
    expect((await (await demo('owner')).req('/staff/site', { ...site, on: false })).s).toBe(403)
  })
  it('closes with the subscription and keeps shared previews safe', async () => {
    const a = await owner('Blue Door'), site = await a.c.ok('/staff/site'), html = '<title>App</title><meta name="description" content="x" />'
    await a.c.ok('/staff/site', { ...site, on: true, story: '"><script>alert(1)</script> $& food' })
    const head = await siteHead(ctx, '/r/' + a.slug, 'https://x.test', html)
    expect(head).toContain('<title>Blue Door</title>'); expect(head).not.toContain('<script>'); expect(head).toContain('$&#38; food')
    await ctx.db.run("UPDATE restaurants SET status='paused' WHERE slug=?", a.slug)
    expect((await new Client().req('/site/' + a.slug)).s).toBe(404); expect(await siteHead(ctx, '/r/' + a.slug, 'https://x.test', html)).toBe(html)
  })
})

describe('closed days, happy hour and the queue', () => {
  const own = async () => { const c = new Client(); await c.ok('/signup', { name: 'Test Cafe', ownerName: 'Owner', email: 'o@t.invalid', password: 'long-enough-1', currency: 'USD', tz: 'UTC', color: '#2f9c8f', phone: '+44 20 7946 0000', start: 'cafe' }); await letIn(); return c }
  const settings = async (c: Client, patch: any) => { const r = (await c.ok<StaffState>('/staff/state')).restaurant; return c.req('/staff/settings', { name: r.name, tagline: r.tagline, color: r.color, currency: r.currency, logo: r.logo, settings: { ...r.settings, ...patch } }) }
  const dish = { name: 'Flat white', description: '', price: 400, station: 'Kitchen', spice: 0, allergens: [], veg: true, sizes: [], art: { kind: 'drink', hue: 20 }, photo: null, prepMin: 5, dealDishId: null, dealPrice: null, popular: false }
  const happy = { on: true, name: 'Happy hour', from: '00:00', to: '23:59', days: [0, 1, 2, 3, 4, 5, 6], pct: 25, categories: [] as string[] }

  it('refuses bookings on closed weekdays and dates, for guests and staff', async () => {
    const c = await own(), day = dayIn(Date.now() + 3 * 86400e3, 'UTC'), other = dayIn(Date.now() + 4 * 86400e3, 'UTC'), wd = new Date(day + 'T12:00Z').getUTCDay()
    const b = { date: day, time: '13:00', tableId: (await c.ok<StaffState>('/staff/state')).plan.tables[0].id, party: 1, name: 'Ann', phone: '5550001111' }
    expect((await settings(c, { closedDays: [wd], closedDates: [other] })).s).toBe(200)
    for (const d of [day, other]) { expect((await new Client().req('/book/test-cafe', { ...b, date: d })).b.error).toContain('closed'); expect((await c.req('/staff/booking', { ...b, date: d })).s).toBe(400) }
    expect((await settings(c, { closedDays: [0, 1, 2, 3, 4, 5, 6] })).s).toBe(400)
    await settings(c, { closedDays: [], closedDates: [] }); await new Client().ok('/book/test-cafe', b)
  })
  it('charges the happy hour price only for its categories, everywhere', async () => {
    const c = await own(); await c.ok('/staff/category', { name: 'Coffee' }); await c.ok('/staff/category', { name: 'Other' })
    const cats = (await c.ok('/staff/menu')).categories, cat = (n: string) => cats.find((x: any) => x.name === n).id
    await c.ok('/staff/dish', { ...dish, categoryId: cat('Coffee') }); await c.ok('/staff/dish', { ...dish, name: 'Toast', categoryId: cat('Other') })
    expect((await settings(c, { happy: { ...happy, categories: [cat('Coffee')] }, autoAccept: true })).s).toBe(200)
    const menu = await c.ok('/staff/menu'), id = (n: string) => menu.dishes.find((d: any) => d.name === n).id, t = (await c.ok('/staff/qr'))[0]
    expect(menu.dishes.find((d: any) => d.name === 'Flat white').price).toBe(400)
    const g = await sit('/table/' + t.qr, 'Ann')
    for (const n of ['Flat white', 'Toast']) await g.ok('/guest/cart', { dishId: id(n), size: null, qty: 1 })
    let s = await g.ok<GuestState>('/guest/state'); expect(s.cart.map(x => x.price)).toEqual([300, 400]); expect(s.happy?.pct).toBe(25); expect(s.refreshAt).toBeGreaterThan(Date.now())
    await g.ok('/guest/order', {}); await c.ok(`/staff/visit/${s.visit.id}/order`, { items: [{ dishId: id('Flat white'), size: null, qty: 1 }] })
    await settings(c, { happy: { ...happy, on: false } })
    s = await g.ok<GuestState>('/guest/state'); expect(s.visit.bill.subtotal).toBe(1000); expect(s.happy).toBeNull()
    expect((await settings(c, { happy: { ...happy, from: '18:00', to: '16:00' } })).s).toBe(400)
  })
  it('moves guests through the queue without showing anyone else', async () => {
    const w = await demo('waiter'), g = new Client(), q0 = (await w.ok<StaffState>('/staff/state')).queue
    expect(q0).toHaveLength(3)
    const { code } = await g.ok('/queue/anaar-house', { name: 'Lina', phone: '+1 555 000 2222', party: 2 })
    expect((await g.req('/queue/anaar-house', { name: 'Lina', phone: '+15550002222', party: 2 })).s).toBe(409)
    const v = await g.ok('/wait/' + code); expect(v).toMatchObject({ ahead: 3, status: 'waiting' }); expect(JSON.stringify(v)).not.toContain('Anita'); expect(v.minutes % 5).toBe(0)
    await w.ok('/staff/queue/' + q0[0].id, { status: 'left' }); expect((await g.ok('/wait/' + code)).ahead).toBe(2)
    const mine = (await w.ok<StaffState>('/staff/state')).queue.find(x => x.name === 'Lina')!
    await w.ok('/staff/queue/' + mine.id, { status: 'called' }); expect((await g.ok('/wait/' + code)).status).toBe('called')
    await w.ok('/staff/seat', { tableId: 't5', guests: 2, queueId: mine.id }); expect((await g.ok('/wait/' + code)).status).toBe('seated')
    expect((await w.req('/staff/seat', { tableId: 't2', guests: 2, queueId: mine.id })).s).toBe(409)
    expect((await w.ok<StaffState>('/staff/state')).tables.find(t => t.id === 't2')!.visitId).toBeNull()
    expect((await g.req(`/wait/${code}/leave`, {})).s).toBe(409)
    const o = await own(); expect((await o.req('/staff/queue/' + q0[1].id, { status: 'left' })).s).toBe(409)
    await settings(o, { queueOn: false }); expect((await g.req('/queue/test-cafe', { name: 'A', phone: '5550003333', party: 1 })).s).toBe(409)
  })
})

describe('takeaway, languages, rewards and replay', () => {
  const order = (c: Client, x: any = {}) => c.ok('/takeaway/anaar-house').then(p => c.req('/takeaway/anaar-house', { name: 'Lina', phone: '+1 555 000 7777', pickup: null, collect: true, items: [{ dishId: p.menu.dishes.find((d: any) => d.name === 'Garlic Naan').id, size: null, qty: 2, note: '' }], ...x }))
  it('takes a takeaway from the phone to the counter', async () => {
    const g = new Client(), w = await demo('waiter'), { b: { code }, s } = await order(g); expect(s).toBe(200)
    let p = await g.ok('/pickup/' + code); expect(p).toMatchObject({ status: 'sent', asap: true, name: 'Lina', bill: { total: 14700, paid: 0 } }); expect(JSON.stringify(p)).not.toContain('5550007777')
    const st = () => w.ok<StaffState>('/staff/state'), v = (await st()).visits.find(x => x.takeaway?.name === 'Lina')!
    expect((await w.req(`/staff/takeaway/${v.id}/collect`, { method: 'cash' })).s).toBe(409)
    expect((await w.req(`/staff/visit/${v.id}/move`, { tableId: 't5' })).s).toBe(409)
    await w.ok(`/staff/order/${v.orders[0].id}/accept`, {}); expect((await g.ok('/pickup/' + code)).status).toBe('cooking'); expect((await g.ok('/pickup/' + code)).startsAt).toBeLessThanOrEqual(Date.now())
    expect((await g.req(`/pickup/${code}/cancel`, {})).s).toBe(409)
    await w.ok(`/staff/order/${v.orders[0].id}/items`, { from: 'cooking' }); expect((await g.ok('/pickup/' + code)).status).toBe('ready')
    await w.ok(`/staff/takeaway/${v.id}/collect`, { method: 'cash' })
    p = await g.ok('/pickup/' + code); expect(p.status).toBe('collected'); expect(p.bill).toMatchObject({ subtotal: 14000, total: 14700, paid: 14700 })
    expect((await st()).visits.some(x => x.id === v.id)).toBe(false)
    const o = await demo('owner'), m = (await o.ok('/staff/members')).find((x: any) => x.phone === '+15550007777'); expect(m).toMatchObject({ name: 'Lina', visits: 1, stamps: 1, spent: 14700 })
  })
  it('starts a later takeaway in time, and checks the time and who can cancel', async () => {
    const g = new Client(), w = await demo('waiter'), page = await g.ok('/takeaway/anaar-house'), d = page.days.at(-1)
    expect((await order(g, { pickup: { date: d.date, time: '03:00' } })).s).toBe(409)
    const a = await order(g, { pickup: { date: d.date, time: d.times[4] } }), o1 = (await w.ok<StaffState>('/staff/state')).visits.find(x => x.takeaway?.name === 'Lina')!
    await w.ok(`/staff/order/${o1.orders[0].id}/accept`, {})
    const p = await g.ok('/pickup/' + a.b.code); expect(p.order.dueAt).toBe(p.pickupAt); expect(p.startsAt).toBeGreaterThan(Date.now())
    const b = await order(g); await g.ok(`/pickup/${b.b.code}/cancel`, {}); expect((await g.ok('/pickup/' + b.b.code)).status).toBe('cancelled')
    const c = await order(g), o3 = (await w.ok<StaffState>('/staff/state')).visits.find(x => x.orders[0]?.status === 'placed' && x.takeaway?.name === 'Lina')!
    await w.ok(`/staff/order/${o3.orders[0].id}/decline`, {}); expect((await g.ok('/pickup/' + c.b.code)).status).toBe('declined')
    await order(g); await order(g); expect((await order(g)).s).toBe(409)
    const own = new Client(); await own.ok('/signup', { name: 'Off Cafe', ownerName: 'O', email: 'z@t.invalid', password: 'long-enough-1', currency: 'USD', tz: 'UTC', color: '#2f9c8f', phone: '+44 20 7946 0000', start: 'cafe' }); await letIn()
    expect((await g.ok('/takeaway/off-cafe')).reason).toBeTruthy(); expect((await g.req('/takeaway/off-cafe', { name: 'A', phone: '5550001111', pickup: null, items: [{ dishId: 'x', size: null, qty: 1 }] })).s).toBe(409)
  })
  it('keeps translations until the words they translate change', async () => {
    const o = await demo('owner'), menu = await o.ok('/staff/menu'), d = menu.dishes.find((x: any) => x.name === 'Dal Makhani'), get = async () => (await o.ok('/staff/menu')).dishes.find((x: any) => x.id === d.id).tr.fr
    await o.ok('/staff/translate', { lang: 'fr', categories: {}, dishes: { [d.id]: { name: 'Dal crémeux', description: 'Lentilles' } } })
    const { id, categoryId, soldOut: _, tr: __, ...data } = d
    await o.ok('/staff/dish', { ...data, id, categoryId, price: 100 }); expect(await get()).toEqual({ name: 'Dal crémeux', description: 'Lentilles' })
    await o.ok('/staff/dish', { ...data, id, categoryId, description: 'New words' }); expect(await get()).toEqual({ name: 'Dal crémeux' })
    expect((await (await demo('waiter')).req('/staff/translate', { lang: 'fr', categories: {}, dishes: {} })).s).toBe(403)
    await o.ok('/staff/langs', { langs: ['ar'] }); expect((await o.ok('/takeaway/anaar-house')).restaurant.langs).toEqual(['ar'])
  })
  it('counts a stamp for each paid visit and spends them on the reward', async () => {
    const { a, w, dish, state } = await dinner(); await a.ok('/guest/member', { phone: '5550009999' })
    let s = await state(); expect(s.rewards).toMatchObject({ mode: 'visits', threshold: 6, points: 0, redeemable: false })
    await ctx.db.run("UPDATE members SET stamps=6 WHERE phone='5550009999'")
    await a.ok('/guest/redeem', {}); expect((await state()).rewards.points).toBe(0); expect((await a.req('/guest/redeem', {})).s).toBe(409)
    s = await state(); await w.ok(`/staff/order/${s.visit.orders[0].id}/decline`, {}); expect((await state()).rewards.points).toBe(6)
    await w.ok(`/staff/visit/${s.visit.id}/order`, { items: [{ dishId: dish('Garlic Naan').id, size: null, qty: 1 }] })
    await w.ok(`/staff/visit/${s.visit.id}/pay`, { amount: 7350, tip: 0, method: 'cash' }); await w.ok(`/staff/visit/${s.visit.id}/close`, {})
    const o = await demo('owner'), m = (await o.ok('/staff/members')).find((x: any) => x.phone === '5550009999'); expect(m).toMatchObject({ stamps: 7, visits: 1, spent: 7350 })
    await o.ok('/staff/member/delete', { phone: '5550009999' }); expect((await o.ok('/staff/members')).some((x: any) => x.phone === '5550009999')).toBe(false)
    expect((await w.req('/staff/members')).s).toBe(403)
  })
  it('keeps a new signup shut until the seller approves it', async () => {
    const o = new Client(), form = { name: 'New Place', ownerName: 'Ann', email: 'ann@new.invalid', password: 'long-enough-1', phone: '+44 20 7946 0000', currency: 'USD', tz: 'UTC', color: '#112233', start: 'cafe' }
    expect((await o.req('/signup', { ...form, phone: '' })).s).toBe(400); expect((await o.ok('/signup', form)).me.restaurant.status).toBe('pending')
    const status = async () => (await o.ok('/me')).me.restaurant.status, { id, slug } = (await o.ok('/me')).me.restaurant
    const { qr } = (await ctx.db.get('SELECT qr FROM tables WHERE rid=? LIMIT 1', id))!, guest = new Client()
    const shut = async () => { for (const x of ['/staff/state', '/staff/menu', '/staff/qr', '/staff/live']) expect((await o.req(x)).s, x).toBe(403); expect((await o.req('/staff/team', {})).s).toBe(403); expect((await guest.req(`/table/${qr}/join`, { name: 'A' })).s).toBe(402); expect((await guest.req('/site/' + slug)).s).toBe(404) }
    await shut()
    for (const c of [o, guest, await demo('owner')]) expect((await c.req(`/platform/restaurants/${id}/approve`, {})).s).toBe(401)
    await ensurePlatform(ctx, 'seller@example.com', 'local-test-only'); const a = new Client(), at = `/platform/restaurants/${id}`; await a.ok('/login', { email: 'seller@example.com', password: 'local-test-only' })
    expect((await a.ok('/platform/restaurants')).find((r: any) => r.id === id)).toMatchObject({ status: 'pending', ownerName: 'Ann', owner: form.email, settings: { phone: '+442079460000' } })
    expect((await a.req(at, { status: 'active' })).s).toBe(409)
    await a.ok(at + '/decline', {}); expect(await status()).toBe('declined'); await shut(); expect((await a.req(at + '/decline', {})).s).toBe(409)
    await a.ok(at + '/approve', {}); expect(await status()).toBe('trial'); expect((await a.req(at + '/approve', {})).s).toBe(409)
    expect((await o.ok('/staff/state')).restaurant.trialEnds).toBeGreaterThan(Date.now() + 13.9 * 86400e3); await guest.ok(`/table/${qr}/join`, { name: 'A' })
    await a.ok('/platform/restaurants', { name: 'By Hand', ownerName: 'Bo', email: 'bo@new.invalid', password: 'long-enough-1', currency: 'USD', tz: 'UTC', start: 'cafe' })
    expect((await a.ok('/platform/restaurants')).find((r: any) => r.name === 'By Hand').status).toBe('trial')
  })
  it('passes on a restaurant that wants to talk about a price', async () => {
    const v = new Client(), ask = { restaurant: 'Olive Yard', name: 'Sam', contact: '+44 7700 900123', tables: 18, message: 'Two floors' }
    for (const contact of ['call me', '12345', 'sam@']) expect((await v.req('/talk', { ...ask, contact })).s).toBe(400)
    await v.ok('/talk', ask)
    expect((await v.req('/platform/enquiries')).s).toBe(401); expect((await (await demo('owner')).req('/platform/enquiries')).s).toBe(401)
    await ensurePlatform(ctx, 'seller@example.com', 'local-test-only'); await v.ok('/login', { email: 'seller@example.com', password: 'local-test-only' })
    const [a, ...rest] = await v.ok('/platform/enquiries'); expect(a).toMatchObject(ask); expect(rest).toHaveLength(0)
    await v.ok(`/platform/enquiries/${a.id}/done`, {}); expect(await v.ok('/platform/enquiries')).toHaveLength(0)
    await v.ok('/talk', { ...ask, contact: 'sam@example.com', tables: null, message: '' }); expect((await v.req('/talk', ask)).s).toBe(429)
  })
  it('replays a real day without overlapping tables or private details', async () => {
    const o = await demo('owner'), d = await o.ok<ReplayDay>('/staff/replay'), seats = Object.fromEntries((await o.ok<StaffState>('/staff/state')).plan.tables.map(t => [t.id, t.seats]))
    expect(d.visits.length).toBeGreaterThan(9); expect(d.visits.every(v => v.tableIds.length)).toBe(true); expect(JSON.stringify(d)).not.toContain('Nadia')
    const past = d.visits.filter(v => v.to)
    for (const v of past) expect(past.some(x => x !== v && x.tableIds[0] === v.tableIds[0] && x.from < v.to! && x.to! > v.from)).toBe(false)
    const end = momentAt(d, d.to, seats), mid = momentAt(d, past[3].from + 60e3, seats)
    expect(mid.taken).toBeGreaterThan(0); expect(end.sales).toBe(d.payments.reduce((n, p) => n + p.amount, 0))
    expect((await o.req('/staff/replay?day=nope')).s).toBe(400); expect((await o.ok('/staff/replay?day=2020-01-01')).visits).toHaveLength(0)
  })
})
