import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import { DEFAULT_SETTINGS, type Ctx } from '../server/core.ts'
import { daily } from '../server/daily.ts'
import { openReader } from '../server/menu-photo.ts'
import { ensurePlatform } from '../server/setup.ts'
import { siteHead } from '../server/site.ts'
import { addDays, dayIn, zonedToUtc } from '../shared/time.ts'
import type { GuestState, StaffState } from '../shared/types.ts'
import { menu as photo, sent, settled, testCtx } from './ctx.ts'

const DAY = 86400e3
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
const post = async () => { await settled(); return sent.splice(0) }
const heads = async () => (await post()).map(l => `${l.to}: ${l.subject}`).sort()
const PASS = 'longenough', OWNER = 'ann@example.com', ADMIN = 'me@example.com', GUEST = 'guest@example.com'
let owner: Client, admin: Client, rid: string, slug: string
const login = async (email: string) => { const c = new Client(); await c.ok('/login', { email, password: PASS }); return c }
const hire = async (role: string) => { await owner.ok('/staff/team', { name: role, email: role + '@example.com', password: PASS, role }); await post(); return login(role + '@example.com') }
const state = () => owner.ok<StaffState>('/staff/state')
const dishes = async () => (await owner.ok('/staff/menu')).dishes as { id: string; name: string; soldOut: boolean; price: number }[]
async function dish(name: string, price: number, x = {}) {
  const cid = (await owner.ok('/staff/menu')).categories[0].id
  await owner.ok('/staff/dish', { categoryId: cid, name, description: '', price, station: 'Kitchen', spice: 0, allergens: [], veg: true, sizes: [], art: { kind: 'curry', hue: 1 }, photo: null, prepMin: 10, dealDishId: null, dealPrice: null, popular: false, ...x })
  return (await dishes()).find(d => d.name === name)!.id
}
const set = async (x: object) => { const r = (await owner.ok('/me')).me.restaurant; return owner.req('/staff/settings', { name: r.name, tagline: r.tagline, color: r.color, currency: r.currency, logo: r.logo, settings: { ...DEFAULT_SETTINGS, ...r.settings, ...x } }) }
const seat = async () => { const t = (await state()).tables.find(t => !t.visitId)!; await owner.ok('/staff/seat', { tableId: t.id, guests: 2 }); return (await state()).tables.find(x => x.id === t.id)!.visitId! }
const order = (vid: string, dishId: string, qty = 1, size: string | null = null) => owner.req(`/staff/visit/${vid}/order`, { items: [{ dishId, size, qty }] })
const guest = async (name = 'Gus') => { const c = new Client(), qr = (await owner.ok('/staff/qr'))[0].qr; await c.ok(`/table/${qr}/join`, { name }); return c }

beforeEach(async () => {
  ({ ctx, stop } = await testCtx()); app = createApp(ctx); photo.page = { sections: [] }
  await ensurePlatform(ctx, ADMIN, PASS); admin = await login(ADMIN); owner = new Client()
  const { me } = await owner.ok('/signup', { name: 'Olive Tree', ownerName: 'Ann', email: OWNER, password: PASS, currency: 'USD', tz: 'UTC', color: '#114422', phone: '5550001111', start: 'cafe' })
  rid = me.restaurant.id; slug = me.restaurant.slug
  await admin.ok(`/platform/restaurants/${rid}/approve`, {}); await post()
})
afterEach(() => stop())

describe('stock', () => {
  const add = async (name: string, have: number, low = 0, cost = 0) => { await owner.ok('/staff/stock', { name, unit: 'kg', have, low, cost }); return (await owner.ok('/staff/stock')).stock.find((s: any) => s.name === name).id as string }
  const left = async (sid: string) => (await owner.ok('/staff/stock')).stock.find((s: any) => s.id === sid).have
  it('goes down with orders, warns once, sells out and comes back by itself', async () => {
    const rice = await add('Rice', 1000, 600, 400), d = await dish('Biryani', 1000), v = await seat()
    await owner.ok('/staff/recipe/' + d, { lines: { '': [{ sid: rice, qty: 250 }] }, costs: {} })
    expect((await order(v, d, 2)).s).toBe(200); expect(await left(rice)).toBe(500)
    const [mail] = await post(); expect(mail.subject).toBe('Rice is running low'); expect(mail.text).toContain('0.5 kg left')
    await order(v, d, 2); expect(await left(rice)).toBe(0); expect(await heads()).toEqual([])
    expect((await dishes())[0].soldOut).toBe(true); expect((await order(v, d)).s).toBe(409)
    // A cancelled dish that was never cooked gives its rice back.
    const items = (await state()).visits[0].orders.flatMap(o => o.items)
    await owner.ok('/staff/item/' + items[0].id, { status: 'cancelled' })
    expect(await left(rice)).toBe(500); expect((await dishes())[0].soldOut).toBe(false)
    // One that was cooked does not.
    await owner.ok('/staff/item/' + items[1].id, { status: 'ready' }); await owner.ok('/staff/item/' + items[1].id, { status: 'cancelled' })
    expect(await left(rice)).toBe(500)
    await owner.ok(`/staff/stock/${rice}/move`, { kind: 'delivery', qty: 5000, cost: 500 }); expect(await left(rice)).toBe(5500)
    await owner.ok(`/staff/stock/${rice}/move`, { kind: 'waste', qty: 500 }); await owner.ok(`/staff/stock/${rice}/move`, { kind: 'count', qty: 4000 }); expect(await left(rice)).toBe(4000)
    expect((await owner.ok(`/staff/stock/${rice}/moves`)).map((m: any) => [m.kind, m.qty])).toEqual([['count', -1000], ['waste', -500], ['delivery', 5000], ['count', 1000]])
  })
  it('leaves a dish that staff switched off alone', async () => {
    const oil = await add('Oil', 100), d = await dish('Chips', 500)
    await owner.ok('/staff/recipe/' + d, { lines: { '': [{ sid: oil, qty: 200 }] }, costs: {} }); expect((await dishes())[0].soldOut).toBe(true)
    await owner.ok('/staff/soldout', { dishId: d, soldOut: true })
    await owner.ok(`/staff/stock/${oil}/move`, { kind: 'delivery', qty: 5000 }); expect((await dishes())[0].soldOut).toBe(true)
    await owner.ok('/staff/soldout', { dishId: d, soldOut: false }); expect((await dishes())[0].soldOut).toBe(false)
  })
  it('only sells out when no size can be made, and keeps recipes when a size is renamed', async () => {
    const x = await add('Dough', 300, 0, 1000), d = await dish('Pizza', 800, { sizes: [{ name: 'Small', price: 800 }, { name: 'Large', price: 1200 }] })
    await owner.ok('/staff/recipe/' + d, { lines: { Small: [{ sid: x, qty: 200 }], Large: [{ sid: x, qty: 400 }] }, costs: {} })
    expect((await dishes())[0].soldOut).toBe(false)
    await dish('Pizza', 800, { id: d, sizes: [{ name: 'Little', price: 800 }, { name: 'Large', price: 1200 }] })
    expect((await owner.ok('/staff/stock')).recipes[0].lines).toEqual({ Little: [{ sid: x, qty: 200 }], Large: [{ sid: x, qty: 400 }] })
    const v = await seat(); await order(v, d, 1, 'Little'); expect((await dishes())[0].soldOut).toBe(true)
    const { rows } = await owner.ok('/staff/profit')
    expect(rows).toMatchObject([{ size: 'Little', price: 800, cost: 200, qty: 1, sales: 800 }, { size: 'Large', price: 1200, cost: 400, qty: 0 }])
    await owner.ok(`/staff/stock/${x}/delete`, {}); expect((await dishes())[0].soldOut).toBe(false)
  })
  it('hides costs from the kitchen and everything from drivers', async () => {
    const rice = await add('Rice', 1000, 0, 400), cook = await hire('kitchen'), driver = await hire('driver')
    expect((await cook.ok('/staff/stock')).stock[0].cost).toBeNull(); expect((await cook.req('/staff/profit')).s).toBe(403)
    await cook.ok(`/staff/stock/${rice}/move`, { kind: 'delivery', qty: 1000, cost: 1 }); expect((await owner.ok('/staff/stock')).stock[0].cost).toBe(400)
    expect((await driver.req('/staff/stock')).s).toBe(403); expect((await owner.req('/staff/stock', { name: 'rice', unit: 'kg', low: 0, cost: 0 })).s).toBe(409)
  })
})

describe('gift cards', () => {
  it('pay in parts, at the table and by staff, and never go below zero', async () => {
    const d = await dish('Soup', 1000)
    const card = await owner.ok('/staff/cards', { amount: 1500, method: 'cash', name: 'Mia', message: 'Enjoy', email: GUEST, months: 12 })
    const [mail] = await post(); expect(mail.to).toBe(GUEST); expect(mail.text).toContain(card.code); expect(mail.text).toContain('$15')
    const g = await guest(); await g.ok('/guest/cart', { dishId: d, size: null, qty: 1 }); await g.ok('/guest/order', {})
    const v = (await state()).visits[0]; await owner.ok(`/staff/order/${v.orders[0].id}/accept`, {})
    expect((await g.req('/guest/pay', { mode: 'full', tipPct: 0, method: 'gift', code: 'AAAAA-AAAAA' })).s).toBe(404)
    await g.ok('/guest/pay', { mode: 'full', tipPct: 10, method: 'gift', code: card.code.toLowerCase() })
    expect((await owner.ok('/staff/cards'))[0].rest).toBe(1500)
    await owner.ok(`/staff/payment/${(await state()).visits[0].payments[0].id}/confirm`, {}); expect((await owner.ok('/staff/cards'))[0].rest).toBe(400)
    await order(v.id, d); const over = await owner.req(`/staff/visit/${v.id}/pay`, { amount: 1000, tip: 0, method: 'gift', code: card.code }); expect(over.b.error).toContain('$4 ')
    await owner.ok(`/staff/visit/${v.id}/pay`, { amount: 400, tip: 0, method: 'gift', code: card.code })
    expect((await owner.req('/staff/cards/check', { code: card.code })).b.error).toContain('used up')
    const c2 = await owner.ok('/staff/cards', { amount: 500, method: 'card' }); await owner.ok(`/staff/cards/${c2.id}/stop`, {}); expect((await owner.req('/staff/cards/check', { code: c2.code })).s).toBe(404)
    expect((await owner.ok('/staff/report')).cards).toBe(2000)
    expect(await (await hire('waiter')).ok('/staff/cards')).toEqual([])
  })
})

describe('birthdays', () => {
  it('give one discount a year, once staff agree, and one email that can be stopped', async () => {
    const today = dayIn(Date.now(), 'UTC').slice(5), far = addDays(dayIn(Date.now(), 'UTC'), 40).slice(5), g = await guest()
    expect((await g.req('/guest/birthday', { phone: '5551112222', birthday: today })).s).toBe(409)
    expect((await set({ birthdayOn: true, birthdayPct: 25 })).s).toBe(200)
    expect((await g.req('/guest/birthday', { phone: '5551112222', birthday: '02-31' })).s).toBe(400)
    await g.ok('/guest/birthday', { phone: '5551112222', birthday: today, email: GUEST })
    expect((await g.ok<GuestState>('/guest/state')).birthday).toEqual({ pct: 25, known: true, on: true })
    // Saying another date later changes nothing.
    await g.ok('/guest/birthday', { phone: '5551112222', birthday: far }); expect((await g.ok<GuestState>('/guest/state')).birthday!.on).toBe(true)
    await daily(ctx); const [mail] = (await post()).filter(m => m.to === GUEST); expect(mail.subject).toBe('Happy birthday from Olive Tree')
    await daily(ctx); expect((await heads()).filter(h => h.startsWith(GUEST))).toEqual([])
    const v = (await state()).visits[0]; expect(v.birthday!.name).toBe('Gus')
    await owner.ok(`/staff/visit/${v.id}/birthday`, { dinerId: v.birthday!.dinerId })
    expect((await state()).visits[0]).toMatchObject({ discountPct: 25, birthday: null }); expect((await owner.req(`/staff/visit/${v.id}/birthday`, { dinerId: v.birthday!.dinerId })).s).toBe(409)
    await new Client().ok('/stop/' + /stop\/([\w-]+)/.exec(mail.text)![1], {}); expect((await owner.ok('/staff/members'))[0]).toMatchObject({ email: null, birthday: today })
    await owner.ok('/staff/member', { phone: '5551112222', name: 'Gus', email: '', birthday: far }); expect((await owner.ok('/staff/members'))[0].birthday).toBe(far)
  })
})

describe('delivery', () => {
  const areas = [{ name: 'Centre', fee: 300, min: 1500 }]
  const send = (d: string, x = {}) => new Client().req('/takeaway/' + slug, { name: 'Dee', phone: '5553334444', email: GUEST, pickup: { date: addDays(dayIn(Date.now(), 'UTC'), 1), time: '19:00' }, bring: { address: '4 Long Street', area: 'Centre' }, items: [{ dishId: d, size: null, qty: 2 }], ...x })
  it('runs from the order to the door', async () => {
    const d = await dish('Pie', 1000), driver = await hire('driver'); await owner.ok('/staff/team', { name: 'Other', email: 'other@example.com', password: PASS, role: 'driver' }); const other = await login('other@example.com'); await post()
    expect((await set({ deliveryOn: true, areas: [] })).s).toBe(400)
    expect((await send(d)).s).toBe(409)
    expect((await set({ deliveryOn: true, areas })).s).toBe(200)
    const page = await new Client().ok('/takeaway/' + slug); expect(page).toMatchObject({ reason: null, collect: false, delivery: { areas, drive: 20 } })
    expect((await send(d, { bring: null })).s).toBe(409); expect((await send(d, { bring: { address: '4 Long Street', area: 'Moon' } })).s).toBe(409)
    expect((await send(d, { items: [{ dishId: d, size: null, qty: 1 }] })).b.error).toContain('$15'); expect((await state()).visits).toHaveLength(0)
    const { b: { code } } = await send(d), see = () => new Client().ok('/pickup/' + code)
    expect(await see()).toMatchObject({ status: 'sent', bill: { fee: 300, total: 2300 }, delivery: { address: '4 Long Street', driver: null } })
    const mails = await post(); expect(mails.find(m => m.to === GUEST)!.text).toContain('Delivery: $3'); expect(mails.find(m => m.to === OWNER)!.text).toContain('4 Long Street, Centre')
    const v = (await state()).visits[0], vid = v.id
    expect((await driver.req(`/staff/takeaway/${vid}/go`, { out: true })).s).toBe(409)
    await owner.ok(`/staff/order/${v.orders[0].id}/accept`, {}); expect((await state()).visits[0].orders[0].dueAt).toBe(v.takeaway!.pickupAt - 20 * 60e3)
    await owner.ok(`/staff/order/${v.orders[0].id}/items`, { from: 'cooking' }); await post()
    const me = (await driver.ok('/me')).me.id; await owner.ok(`/staff/takeaway/${vid}/driver`, { uid: me })
    expect((await other.req(`/staff/takeaway/${vid}/go`, { out: true })).s).toBe(403)
    await driver.ok(`/staff/takeaway/${vid}/go`, { out: true }); expect(await see()).toMatchObject({ status: 'gone', delivery: { driver: 'driver' } })
    const [l] = await post(); expect(l.subject).toContain('on its way'); expect(l.text).toContain('$23')
    await driver.ok(`/staff/takeaway/${vid}/collect`, { method: 'cash' }); expect((await see()).status).toBe('collected')
    expect((await ctx.db.get('SELECT uid,amount FROM payments'))).toEqual({ uid: me, amount: 2300 })
    expect((await driver.req('/staff/report')).s).toBe(403); expect((await driver.req(`/staff/item/${v.orders[0].items[0].id}`, { status: 'cooking' })).s).toBe(403)
  })
  it('takes a gift card for a part and the rest in cash', async () => {
    const d = await dish('Pie', 1000); await set({ deliveryOn: true, areas }); await send(d)
    const v = (await state()).visits[0]; await owner.ok(`/staff/order/${v.orders[0].id}/accept`, {})
    const card = await owner.ok('/staff/cards', { amount: 1000, method: 'cash' })
    await owner.ok(`/staff/takeaway/${v.id}/collect`, { method: 'gift', code: card.code }); expect((await state()).visits[0].bill.remaining).toBe(1300)
    await owner.ok(`/staff/takeaway/${v.id}/collect`, { method: 'cash' }); expect((await state()).visits).toHaveLength(0)
  })
})

describe('shifts and tips', () => {
  it('plans a week, copies it and refuses what makes no sense', async () => {
    const w = await hire('waiter'), uid = (await w.ok('/me')).me.id, mon = '2027-03-01', next = '2027-03-08'
    await owner.ok('/staff/shift', { uid, day: '2027-03-03', from: '17:00', to: '01:00', note: 'Terrace' })
    expect((await w.req('/staff/shift', { uid, day: mon, from: '10:00', to: '12:00' })).s).toBe(403)
    expect((await owner.req('/staff/shift', { uid: 'nobody', day: mon, from: '10:00', to: '12:00' })).s).toBe(404)
    expect(await owner.ok('/staff/shifts/copy', { from: next })).toEqual({ n: 1 }); expect((await owner.req('/staff/shifts/copy', { from: next })).s).toBe(409)
    expect((await w.ok('/staff/shifts?from=' + next)).shifts).toMatchObject([{ uid, day: '2027-03-10', from: '17:00', to: '01:00', note: 'Terrace' }])
  })
  it('shares tips between the people who were there', async () => {
    const w = await hire('waiter'), k = await hire('kitchen'), d = await dish('Soup', 1000), v = await seat(), today = dayIn(Date.now(), 'UTC'), yesterday = addDays(today, -1), see = (c: Client) => c.ok(`/staff/hours?from=${yesterday}&to=${yesterday}`)
    await w.ok('/staff/clock', { in: true }); expect((await w.req('/staff/clock', { in: true })).s).toBe(409); await w.ok('/staff/clock', { in: false }); expect((await w.req('/staff/clock', { in: false })).s).toBe(409); await k.ok('/staff/clock', { in: true }); await k.ok('/staff/clock', { in: false })
    const at = (t: string) => zonedToUtc(yesterday, t, 'UTC'); await ctx.db.run("UPDATE clock SET started=?,ended=CASE WHEN name='waiter' THEN ?::bigint ELSE ?::bigint END", at('10:00'), at('20:00'), at('15:00'))
    await order(v, d, 2); for (const [tip, t] of [[90, '09:00'], [101, '14:00'], [50, '18:00']] as const) { await w.ok(`/staff/visit/${v}/pay`, { amount: 500, tip, method: 'cash' }); await ctx.db.run('UPDATE payments SET created=? WHERE tip=?', at(t), tip) }
    const h = await see(owner); expect(h.people.map((p: any) => [p.name, p.minutes])).toEqual([['waiter', 600], ['kitchen', 300]]); expect(h.people[0].tips + h.people[1].tips).toBe(151); expect(h.people[1].tips).toBeGreaterThanOrEqual(50); expect(h.people[0].tips).toBeGreaterThanOrEqual(100); expect(h.unshared).toBe(90)
    const mine = await see(w); expect(mine.people).toHaveLength(1); expect(mine.people[0].name).toBe('waiter')
    await set({ tips: 'taker' }); expect((await see(owner)).people.find((p: any) => p.name === 'waiter').tips).toBe(241)
    // Forgotten hours can be added, but not twice.
    const uid = (await k.ok('/me')).me.id
    await owner.ok('/staff/hours', { uid, day: addDays(today, -3), from: '18:00', to: '02:00' }); expect((await owner.req('/staff/hours', { uid, day: addDays(today, -3), from: '20:00', to: '23:00' })).s).toBe(409)
    expect((await owner.ok(`/staff/hours?from=${addDays(today, -3)}&to=${addDays(today, -3)}`)).people[0].minutes).toBe(480)
  })
})

describe('branches and web addresses', () => {
  it('gives one owner two restaurants that stay apart', async () => {
    await dish('Soup', 1000); const w = await hire('waiter'); expect((await w.req('/staff/branches', { name: 'Second' })).s).toBe(403)
    const { id } = await owner.ok('/staff/branches', { name: 'Olive Harbour' })
    expect(await heads()).toEqual([`${OWNER}: We have received your DineLume signup`, `${ADMIN}: New signup: Olive Harbour`])
    expect((await owner.req('/branch', { id })).s).toBe(409)
    await admin.ok(`/platform/restaurants/${id}/approve`, {}); expect(await heads()).toEqual([`${OWNER}: Olive Harbour is approved`])
    const { me } = await owner.ok('/branch', { id }); expect(me.restaurant.name).toBe('Olive Harbour'); expect(me.branches.map((b: any) => b.name)).toEqual(['Olive Tree', 'Olive Harbour'])
    expect((await dishes()).map(d => d.name)).toEqual(['Soup']); await dish('Harbour Fish', 2000)
    expect((await owner.ok('/staff/team')).map((u: any) => u.email)).toEqual([OWNER]); expect((await w.req('/branch', { id })).s).toBe(404)
    await owner.ok('/branch', { id: rid }); expect(await dishes()).toHaveLength(1)
    expect((await owner.ok('/staff/branches')).map((b: any) => b.open)).toEqual([0, 0])
    expect((await admin.ok('/platform/restaurants')).find((r: any) => r.id === id)).toMatchObject({ owner: OWNER, ownerName: 'Ann' })
  })
  it('opens the website at its own address', async () => {
    expect((await owner.req('/staff/domain', { domain: 'not an address' })).s).toBe(400); expect((await owner.req('/staff/domain', { domain: 'x.test' })).s).toBe(400)
    expect(await owner.ok('/staff/domain', { domain: 'https://Olive-Tree.com/menu' })).toEqual({ domain: 'olive-tree.com', seen: null })
    expect((await post())[0].text).toContain('olive-tree.com')
    const html = '<head><title>A</title><meta name="description" content="x" /></head>'
    expect(await siteHead(ctx, '/', 'https://x.test', html)).toBe(html); expect(await siteHead(ctx, '/', 'https://other.com', html)).toBe(html)
    expect(await siteHead(ctx, '/', 'https://www.olive-tree.com', html)).toContain(`<meta name="restaurant" content="${slug}" />`)
    expect((await owner.ok('/staff/domain')).seen).toBeGreaterThan(0)
  })
})

describe('monthly invoices', () => {
  it('are written, sent, chased and paid', async () => {
    const now = Date.now(), first = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)
    expect((await owner.req('/platform/billing')).s).toBe(401)
    await admin.ok('/platform/billing/how', { how: 'Bank: 123', link: 'https://pay.example.com/olive' }); expect((await admin.req('/platform/billing/how', { how: '', link: 'javascript:alert(1)' })).s).toBe(400)
    await admin.ok(`/platform/restaurants/${rid}/price`, { price: 4900, currency: 'USD', first }); expect((await owner.ok('/staff/billing')).invoices).toEqual([])
    await admin.ok(`/platform/restaurants/${rid}`, { status: 'active' }); await post()
    await daily(ctx); await daily(ctx)
    const [l, ...more] = (await post()).filter(m => m.subject.startsWith('Invoice')); expect(more).toEqual([]); expect(l.subject).toBe('Invoice 1001 for Olive Tree'); expect(l.text).toContain('$49'); expect(l.text).toContain('Bank: 123'); expect(l.text).toContain('https://pay.example.com/olive')
    const b = await owner.ok('/staff/billing'); expect(b.invoices).toHaveLength(1); expect(b.next).toBeGreaterThan(now); const { id } = b.invoices[0]
    const late = async (d: number) => { await ctx.db.run('UPDATE invoices SET due=?', now - d * DAY); await daily(ctx); return (await heads()).filter(h => /nvoice|paid/.test(h)) }
    expect(await late(-1)).toEqual([`${OWNER}: Reminder: invoice 1001 is due soon`]); expect(await late(1)).toEqual([`${OWNER}: Invoice 1001 is late`]); expect(await late(1)).toEqual([])
    expect(await late(6)).toEqual([`${OWNER}: Invoice 1001 is still open`, `${ADMIN}: Olive Tree has not paid`])
    await owner.ok(`/staff/billing/${id}/said`, { ref: 'TX 55' }); const [said] = await post(); expect(said.subject).toBe('Olive Tree says they have paid'); expect(said.text).toContain('TX 55')
    await admin.ok(`/platform/invoices/${id}/paid`, {}); expect(await heads()).toEqual([`${OWNER}: Invoice 1001 is paid`]); expect((await owner.req(`/staff/billing/${id}/said`, { ref: '' })).s).toBe(409)
    expect((await admin.ok('/platform/billing')).invoices[0]).toMatchObject({ name: 'Olive Tree', number: 1001 })
  })
})

describe('the day in numbers', () => {
  it('arrives once, for a day with guests', async () => {
    await daily(ctx); expect(await heads()).toEqual([])
    const d = await dish('Soup', 1000), v = await seat(); await order(v, d, 3); await owner.ok(`/staff/visit/${v}/pay`, { amount: 3000, tip: 200, method: 'card' })
    const at = zonedToUtc(addDays(dayIn(Date.now(), 'UTC'), -1), '19:20', 'UTC')
    for (const [t, c] of [['payments', 'created'], ['orders', 'created'], ['visits', 'opened']]) await ctx.db.run(`UPDATE ${t} SET ${c}=?`, at)
    await daily(ctx); const [l, ...more] = await post(); expect(more).toEqual([]); expect(l.to).toBe(OWNER); expect(l.subject).toContain('$30'); expect(l.text).toContain('Busiest hour: 19:00 to 20:00'); expect(l.text).toContain('Soup: 3 sold'); expect(l.text).toContain('Guests: 2')
    await daily(ctx); expect(await heads()).toEqual([])
  })
})

describe('a menu from a photo', () => {
  const data = 'data:image/jpeg;base64,/9j/AAAA'
  it('is read, checked and saved without doubles', async () => {
    const d = { description: '', veg: true, spice: 0, look: 'soup' as const, sizes: [] }
    photo.page = { sections: [{ name: ' Starters ', dishes: [{ ...d, name: 'Tomato  soup', price: 4.5 }, { ...d, name: 'Wings', price: null, spice: 9, sizes: [{ name: 'Half', price: 5 }, { name: 'Full', price: 9 }] }, { ...d, name: 'Odd', price: -3 }, { ...d, name: '  ', price: 1 }] }, { name: 'Empty', dishes: [] }] }
    const { sections } = await owner.ok('/staff/menu-photo', { data })
    expect(sections).toMatchObject([{ name: 'Starters', dishes: [{ name: 'Tomato soup', price: 450, sizes: [] }, { name: 'Wings', price: 500, spice: 3, sizes: [{ name: 'Half', price: 500 }, { name: 'Full', price: 900 }] }, { name: 'Odd', price: null }] }]); expect(sections).toHaveLength(1)
    expect((await owner.req('/staff/menu-import', { sections })).s).toBe(400)
    sections[0].dishes[2].price = 700; expect(await owner.ok('/staff/menu-import', { sections })).toEqual({ n: 3 }); expect(await owner.ok('/staff/menu-import', { sections })).toEqual({ n: 0 })
    expect((await dishes()).map(x => [x.name, x.price])).toEqual([['Tomato soup', 450], ['Wings', 500], ['Odd', 700]]); expect((await owner.ok('/staff/menu')).categories).toHaveLength(4)
    expect((await (await hire('waiter')).req('/staff/menu-photo', { data })).s).toBe(403); expect((await owner.req('/staff/menu-photo', { data: 'data:text/html;base64,AAAA' })).s).toBe(400)
    ctx.read = null; expect(await owner.ok('/staff/menu-photo')).toEqual({ on: false }); expect((await owner.req('/staff/menu-photo', { data })).s).toBe(409)
  })
  it('stays off without a key', () => { expect(openReader({})).toBeNull(); expect(openReader({ ANTHROPIC_API_KEY: ' ' })).toBeNull() })
})

describe('getting started', () => {
  it('ticks itself off', async () => {
    const left = async () => (await owner.ok('/staff/setup')).steps.filter((s: any) => !s.done).map((s: any) => s.key)
    expect(await left()).toEqual(['details', 'menu', 'hall', 'rules', 'codes', 'team', 'order', 'site', 'google'])
    for (const n of ['A', 'B', 'C']) await dish(n, 100)
    await hire('waiter'); await owner.ok('/staff/setup', { key: 'codes' })
    expect((await set({ address: '1 Road', google: 'https://evil.com/google.com' })).s).toBe(400); expect((await set({ address: '1 Road', google: 'https://g.page/r/abc/review' })).s).toBe(200)
    expect(await left()).toEqual(['hall', 'rules', 'order', 'site']); expect((await new Client().ok('/takeaway/' + slug)).restaurant.google).toBe('https://g.page/r/abc/review')
    await owner.ok('/staff/setup', { hidden: true }); expect((await owner.ok('/staff/setup')).hidden).toBe(true)
  })
})
