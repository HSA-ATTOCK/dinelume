import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { AI_MOST, openAi, schemaOf, type Question } from '../server/ai.ts'
import { createApp } from '../server/app.ts'
import { DEFAULT_SETTINGS, type Ctx } from '../server/core.ts'
import { daily } from '../server/daily.ts'
import { forecast, facts } from '../server/insight.ts'
import { isPushService, sendWith } from '../server/push.ts'
import { ensurePlatform } from '../server/setup.ts'
import { goesWith } from '../server/waiter.ts'
import { understand } from '../src/staff/spoken.ts'
import { addDays, dayIn, zonedToUtc } from '../shared/time.ts'
import { toRestaurant } from '../server/core.ts'
import type { LoyaltyCard, StaffState } from '../shared/types.ts'
import { asked, says, sent, settled, testCtx } from './ctx.ts'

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
const PASS = 'longenough', OWNER = 'ann@example.com', ADMIN = 'me@example.com'
let owner: Client, rid: string, slug: string
const login = async (email: string) => { const c = new Client(); await c.ok('/login', { email, password: PASS }); return c }
const hire = async (role: string) => { await owner.ok('/staff/team', { name: role, email: role + '@example.com', password: PASS, role }); await post(); return login(role + '@example.com') }
const state = () => owner.ok<StaffState>('/staff/state')
async function dish(name: string, price: number, x = {}, section = 0) {
  const cid = (await owner.ok('/staff/menu')).categories[section].id
  await owner.ok('/staff/dish', { categoryId: cid, name, description: '', price, station: 'Kitchen', spice: 0, allergens: [], veg: true, sizes: [], art: { kind: 'curry', hue: 1 }, photo: null, prepMin: 10, dealDishId: null, dealPrice: null, popular: false, ...x })
  return (await owner.ok('/staff/menu')).dishes.find((d: any) => d.name === name)!.id as string
}
const set = async (x: object) => { const r = (await owner.ok('/me')).me.restaurant; return owner.ok('/staff/settings', { name: r.name, tagline: r.tagline, color: r.color, currency: r.currency, logo: r.logo, settings: { ...DEFAULT_SETTINGS, ...r.settings, ...x } }) }
const seat = async () => { const t = (await state()).tables.find(t => !t.visitId)!; await owner.ok('/staff/seat', { tableId: t.id, guests: 2 }); return (await state()).tables.find(x => x.id === t.id)!.visitId! }
const guest = async (name = 'Gus') => { const c = new Client(), qr = (await owner.ok('/staff/qr'))[0].qr; await c.ok(`/table/${qr}/join`, { name }); return c }
const shop = async () => toRestaurant((await ctx.db.get('SELECT * FROM restaurants WHERE id=?', rid))!)
const member = async (phone: string) => (await ctx.db.get('SELECT * FROM members WHERE rid=? AND phone=?', rid, phone))!

beforeEach(async () => {
  ({ ctx, stop } = await testCtx()); app = createApp(ctx); for (const k of Object.keys(says)) delete says[k as Question['name']]
  await ensurePlatform(ctx, ADMIN, PASS); const admin = await login(ADMIN); owner = new Client()
  const { me } = await owner.ok('/signup', { name: 'Olive Tree', ownerName: 'Ann', email: OWNER, password: PASS, currency: 'USD', tz: 'UTC', color: '#114422', phone: '5550001111', start: 'cafe' })
  rid = me.restaurant.id; slug = me.restaurant.slug
  await admin.ok(`/platform/restaurants/${rid}/approve`, {}); await post()
})
afterEach(() => stop())

describe('the Gemini connection', () => {
  const answer = z.object({ a: z.string(), b: z.number().nullable() }), q = { name: 'ask' as const, system: 'S', turns: [{ who: 'user' as const, text: 'Hi' }], answer, max: 100 }
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  const good = reply.bind(null, 200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking', thought: true }, { text: '{"a":"x",' }, { text: '"b":null}' }] } }] })
  it('sends the key in a header and reads the answer', async () => {
    const calls: [string, RequestInit][] = [], ai = openAi({ GEMINI_API_KEY: ' k ' }, (async (u: string, o: RequestInit) => { calls.push([u, o]); return good() }) as typeof fetch)!
    expect(await ai({ ...q, photo: { type: 'image/png', data: 'AA' } })).toEqual({ a: 'x', b: null })
    const [url, o] = calls[0], body = JSON.parse(o.body as string); expect(url).not.toContain('k='); expect((o.headers as any)['x-goog-api-key']).toBe('k')
    expect(body.contents[0].parts).toEqual([{ inline_data: { mime_type: 'image/png', data: 'AA' } }, { text: 'Hi' }]); expect(schemaOf(answer).properties.b.type).toEqual(['number', 'null'])
  })
  it('tries once more when it is busy, and says why it gave up', async () => {
    let n = 0; const ai = openAi({ GEMINI_API_KEY: 'k' }, (async () => n++ ? good() : reply(503, {})) as unknown as typeof fetch)!
    expect(await ai(q)).toEqual({ a: 'x', b: null }); expect(n).toBe(2)
    const fails = async (r: () => Response) => openAi({ GEMINI_API_KEY: 'k' }, (async () => r()) as unknown as typeof fetch)!(q).then(() => '', e => e.why)
    expect(await fails(() => reply(403, {}))).toBe('setup'); expect(await fails(() => reply(200, { promptFeedback: { blockReason: 'SAFETY' } }))).toBe('refused')
    expect(await fails(() => reply(200, { candidates: [{ finishReason: 'MAX_TOKENS' }] }))).toBe('long'); expect(await fails(() => reply(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }] }))).toBe('unread')
  })
})

describe('the loyalty card', () => {
  const P = '5551112222'
  let tea: string
  beforeEach(async () => { tea = await dish('Tea', 300); await set({ rewardDishId: tea, rewardMode: 'visits', rewardVisits: 3 }) })
  it('is made at the counter, stamped once and gives its reward', async () => {
    expect(await new Client().ok('/loyalty/' + slug)).toMatchObject({ reason: null, mode: 'visits', need: 3, dish: { name: 'Tea' } })
    const g = new Client(), { card } = await g.ok('/loyalty/' + slug, { name: 'Gus', phone: P }), at = () => g.ok<LoyaltyCard>('/card/' + card)
    expect(await at()).toMatchObject({ name: 'Gus', have: 0, need: 3, phone: '•••222', email: false })
    // Knowing a number is not enough to open somebody's card.
    const again = await new Client().req('/loyalty/' + slug, { name: 'Eve', phone: P }); expect(again.s).toBe(409); expect(JSON.stringify(again.b)).not.toContain(card)
    const waiter = await hire('waiter'), cook = await hire('kitchen'); expect((await cook.req('/staff/scan', { card })).s).toBe(403)
    expect(await waiter.ok('/staff/scan', { card })).toMatchObject({ name: 'Gus', phone: P, have: 0, card })
    expect(await waiter.ok('/staff/stamp', { phone: P })).toMatchObject({ have: 1, visits: 1 }); expect((await at()).have).toBe(1)
    const twice = await waiter.req('/staff/stamp', { phone: P }); expect(twice.s).toBe(409); expect(twice.b.error).toBe('Already stamped just now.'); expect((await at()).have).toBe(1)
    expect((await waiter.req('/staff/reward', { phone: P })).s).toBe(409)
    for (let i = 0; i < 2; i++) { await ctx.db.run('UPDATE members SET stamped=stamped-?', 11 * 60e3); await waiter.ok('/staff/stamp', { phone: P }) }
    const both = await Promise.all([waiter.req('/staff/reward', { phone: P }), waiter.req('/staff/reward', { phone: P })]); expect(both.map(x => x.s).sort()).toEqual([200, 409]); expect((await at()).have).toBe(0)
    expect((await waiter.req('/staff/scan', { card: 'nonsense' })).s).toBe(404); expect((await new Client().req('/card/nonsense')).s).toBe(404)
  })
  it('counts a paid bill by itself, but not on top of a scan', async () => {
    const g = await guest(), { card } = await g.ok('/guest/member', { phone: P }); expect(card).toBeTruthy()
    const second = await guest('Eve'); expect((await second.ok('/guest/member', { phone: P })).card).toBeNull()
    const pay = async (v: string) => { await owner.ok(`/staff/visit/${v}/order`, { items: [{ dishId: tea, size: null, qty: 1 }] }); await owner.ok(`/staff/visit/${v}/pay`, { amount: 300, tip: 0, method: 'cash' }); await owner.req(`/staff/visit/${v}/close`, {}) }
    await pay((await state()).visits[0].id); expect(await member(P)).toMatchObject({ stamps: 1, visits: 1, points: 0 })
    await ctx.db.run('UPDATE members SET stamped=stamped-?', 11 * 60e3)
    const back = await guest(); await back.ok('/guest/member', { phone: P }); await owner.ok('/staff/stamp', { phone: P }); await pay((await state()).visits[0].id)
    expect(await member(P)).toMatchObject({ stamps: 2, visits: 2 })
  })
  it('turns an amount into points in points mode', async () => {
    await set({ rewardDishId: tea, rewardMode: 'points', rewardThreshold: 10 }); await owner.ok('/staff/scan/new', { name: 'Gus', phone: P })
    expect((await owner.req('/staff/stamp', { phone: P })).s).toBe(400); expect((await owner.req('/staff/stamp', { phone: P, amount: 500 })).s).toBe(400)
    expect(await owner.ok('/staff/stamp', { phone: P, amount: 10500 })).toMatchObject({ have: 10 }); expect(await owner.ok('/staff/reward', { phone: P })).toMatchObject({ have: 0 })
  })
  it('keeps a birthday once and needs an email before it agrees to offers', async () => {
    const { card } = await new Client().ok('/loyalty/' + slug, { name: 'Gus', phone: P }), g = new Client()
    await g.ok('/card/' + card, { email: '', news: true, birthday: '03-01' }); expect(await member(P)).toMatchObject({ news: 0, birthday: '03-01' })
    await g.ok('/card/' + card, { email: 'guest@example.com', news: true, birthday: '04-01' }); expect(await member(P)).toMatchObject({ news: 1, birthday: '03-01', email: 'guest@example.com' })
    const res = await app.request(`http://x/api/card/${card}/app`); expect(await res.json()).toMatchObject({ start_url: '/c/' + card, name: 'Olive Tree' })
  })
})

describe('the AI waiter', () => {
  it('only suggests what the menu and the guest allow', async () => {
    const soup = await dish('Soup', 400, { allergens: ['Dairy'] }), cake = await dish('Nut cake', 500, { allergens: ['Nuts'] }), steak = await dish('Steak', 2500, { veg: false }), pizza = await dish('Pizza', 900, { sizes: [{ name: 'Small', price: 900 }, { name: 'Large', price: 1500 }] }), gone = await dish('Trout', 800)
    await owner.ok('/staff/soldout', { dishId: gone, soldOut: true })
    const g = await guest(), ask = (x = {}) => g.ok('/guest/ask', { turns: [{ who: 'user', text: 'Something light' }], ...x })
    const n = (name: string) => +new RegExp(`^(\\d+)\\. ${name}`, 'm').exec(asked.at(-1)!.system)![1]
    says.waiter = () => ({ say: ' Try  these. ', picks: ['Soup', 'Nut cake', 'Steak', 'Pizza'].map(x => ({ n: n(x), size: x === 'Pizza' ? 'Large' : null, qty: 99, why: 'good' })).concat({ n: 99, size: null, qty: 1, why: '' }), veg: false, avoid: ['Nuts'], most: 20 })
    const a = await ask(); expect(a.say).toBe('Try these.'); expect(a.picks).toEqual([{ dishId: soup, size: null, qty: 10, why: 'good' }, { dishId: pizza, size: 'Large', qty: 10, why: 'good' }])
    expect(asked[0].system).not.toContain('Trout'); expect(asked[0].system).not.toContain('Gus'); expect(asked[0].quick).toBe(true)
    const b = await ask({ avoid: ['Dairy'] }); expect(b.picks.map((p: any) => p.dishId)).toEqual([pizza]); expect([cake, steak].some(x => b.picks.some((p: any) => p.dishId === x))).toBe(false)
    expect((await g.req('/guest/ask', { turns: [{ who: 'model', text: 'x' }] })).s).toBe(400)
    await set({ waiterOn: false }); expect((await g.req('/guest/ask', { turns: [{ who: 'user', text: 'x' }] })).s).toBe(409); expect((await owner.ok('/me')).me.restaurant.settings.waiterOn).toBe(false)
  })
  it('stops at the daily number', async () => {
    await dish('Soup', 400); says.waiter = () => ({ say: 'Yes', picks: [], veg: false, avoid: [], most: null })
    await set({ takeawayOn: true }); const keep = AI_MOST.waiter; AI_MOST.waiter = 2
    try { const a = () => new Client().req(`/takeaway/${slug}/ask`, { turns: [{ who: 'user', text: 'Hi' }] }); expect([(await a()).s, (await a()).s]).toEqual([200, 200]); const c = await a(); expect(c.s).toBe(429); expect(c.b.error).toContain('tomorrow') } finally { AI_MOST.waiter = keep }
  })
})

/** Puts past evenings into the books: `guests` came and ordered `dishes`. */
async function evening(day: string, guests: number, dishes: [string, number][], hour = '19:00') {
  const at = zonedToUtc(day, hour, 'UTC'), vid = `v${day}${hour}${Math.random()}`, oid = 'o' + vid
  await ctx.db.run('INSERT INTO visits(id,rid,tids,guests,opened,closed) VALUES(?,?,?,?,?,?)', vid, rid, '["t1"]', guests, at, at + 3600e3)
  await ctx.db.run("INSERT INTO orders(id,rid,vid,number,status,created) VALUES(?,?,?,1,'accepted',?)", oid, rid, vid, at)
  for (const [d, q] of dishes) await ctx.db.run("INSERT INTO items(id,oid,dish,name,price,qty,station,status) VALUES(?,?,?,'x',500,?,'Kitchen','served')", oid + d, oid, d, q)
  await ctx.db.run("INSERT INTO payments(id,rid,vid,amount,tip,method,status,created) VALUES(?,?,?,?,0,'cash','confirmed',?)", 'p' + vid, rid, vid, guests * 500, at)
}
describe('what sales say', () => {
  it('finds what goes together, and not what everybody orders', async () => {
    const curry = await dish('Curry', 900), naan = await dish('Naan', 200, {}, 1), tea = await dish('Tea', 100, {}, 2), fish = await dish('Fish', 900), today = dayIn(Date.now(), 'UTC')
    for (let i = 0; i < 6; i++) { await evening(addDays(today, -1 - i), 2, [[curry, 1], [naan, 2], [tea, 1]]); await evening(addDays(today, -1 - i), 2, [[fish, 1], [tea, 1]], '13:00') }
    expect(await goesWith(ctx, rid)).toEqual({ [curry]: [naan], [naan]: [curry] }); expect(await new Client().ok('/with/' + slug)).toEqual({ [curry]: [naan], [naan]: [curry] })
  })
  it('expects the same weekday again, counts bookings and writes the shopping list', async () => {
    const curry = await dish('Curry', 900), today = dayIn(Date.now(), 'UTC'), next = addDays(today, 1)
    await owner.ok('/staff/stock', { name: 'Rice', unit: 'kg', have: 1000, low: 500, cost: 400 }); const rice = (await owner.ok('/staff/stock')).stock[0].id
    await owner.ok('/staff/recipe/' + curry, { lines: { '': [{ sid: rice, qty: 250 }] }, costs: {} })
    expect((await forecast(ctx, await shop(), next)).guests).toBeNull()
    for (const w of [1, 2, 3]) await evening(addDays(next, -7 * w), 20, [[curry, 8]]); for (const w of [1, 2]) await evening(addDays(next, -7 * w - 2), 90, [[curry, 50]])
    const f = await owner.ok('/staff/forecast'); expect(f).toMatchObject({ day: next, guests: { n: 20, low: 18, high: 22 }, dishes: [{ name: 'Curry', qty: 8 }], hours: [{ hour: 19, guests: 20 }], buy: [{ name: 'Rice', need: 2000, have: 1000, buy: 1500, cost: 600 }] }); expect(f.past).toHaveLength(3)
    await ctx.db.run("INSERT INTO bookings(id,rid,code,tid,name,phone,party,starts,ends,status) VALUES('b',?,'c','t1','Big','5550000000',30,?,?,'booked')", rid, zonedToUtc(next, '20:00', 'UTC'), zonedToUtc(next, '22:00', 'UTC'))
    expect(await owner.ok('/staff/forecast')).toMatchObject({ guests: { n: 50, low: 45 }, booked: { guests: 30, tables: 1 } })
    expect((await owner.req('/staff/forecast?day=2020-01-01')).s).toBe(400); expect((await (await hire('waiter')).req('/staff/forecast')).s).toBe(403)
  })
  it('answers the owner from the figures, without guests in them', async () => {
    const q = { turns: [{ who: 'user', text: 'Why was Tuesday slow?' }] }; expect((await owner.req('/staff/ask', q)).s).toBe(409)
    const curry = await dish('Curry', 900); await evening(addDays(dayIn(Date.now(), 'UTC'), -3), 4, [[curry, 3]]); await ctx.db.run("INSERT INTO members(rid,phone,name) VALUES(?,'5559998888','Zebedee')", rid)
    says.ask = () => ({ say: 'It rained.', points: ['Try a deal', ' '], chart: 'best' })
    const a = await owner.ok('/staff/ask', q); expect(a).toMatchObject({ say: 'It rained.', points: ['Try a deal'], chart: { unit: 'count' } }); expect(a.chart.bars[0]).toEqual({ label: 'Curry', v: 3 })
    const { text } = await facts(ctx, await shop()); expect(text).toContain('Curry'); expect(text).not.toMatch(/5559998888|Zebedee/); expect((await (await hire('waiter')).req('/staff/ask', q)).s).toBe(403)
  })
})

describe('guests who stayed away', () => {
  it('get one email if they agreed, and the offer once', async () => {
    const add = (phone: string, news: number, days: number) => ctx.db.run('INSERT INTO members(rid,phone,name,email,news,visits,last) VALUES(?,?,?,?,?,2,?)', rid, phone, 'Gus', `g${phone}@example.com`, news, Date.now() - days * DAY)
    await add('5551112222', 1, 60); await add('5551113333', 0, 60); await add('5551114444', 1, 5)
    await daily(ctx); expect(await post()).toEqual([])
    await set({ winbackOn: true, winbackDays: 45, winbackPct: 15 }); await daily(ctx)
    const mails = await post(); expect(mails.map(m => m.to)).toEqual(['g5551112222@example.com']); expect(mails[0].text).toContain('15% off'); expect(mails[0].text).toContain('/stop/'); await daily(ctx); expect(await post()).toEqual([])
    const g = await guest(); await g.ok('/guest/member', { phone: '5551112222' }); const v = (await state()).visits[0]; expect(v.back?.name).toBe('Gus')
    await owner.ok(`/staff/visit/${v.id}/welcome`, { dinerId: v.back!.dinerId }); expect((await state()).visits[0]).toMatchObject({ discountPct: 15, back: null }); expect((await owner.req(`/staff/visit/${v.id}/welcome`, { dinerId: v.back!.dinerId })).s).toBe(409)
    await new Client().ok('/stop/' + /stop\/([\w-]+)/.exec(mails[0].text)![1], {}); expect(await member('5551112222')).toMatchObject({ email: null, news: 0 })
  })
})

describe('phone alerts', () => {
  it('reach the people on duty, and forget phones that are gone', async () => {
    const got: string[] = []; let gone = ''
    sendWith(async (to, text) => { if (to.endpoint === gone) throw Object.assign(new Error('gone'), { statusCode: 410 }); got.push(to.endpoint.split('/').pop() + ': ' + JSON.parse(text).title) })
    const on = (c: Client, n: string) => c.ok('/staff/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, p256dh: 'p'.repeat(60), auth: 'a'.repeat(20) })
    const waiter = await hire('waiter'), cook = await hire('kitchen'), tea = await dish('Tea', 300)
    expect((await waiter.ok('/staff/push')).key).toMatch(/^[\w-]{80,}$/); expect((await waiter.req('/staff/push', { endpoint: 'https://evil.example.com/x/y', p256dh: 'p'.repeat(60), auth: 'a'.repeat(20) })).s).toBe(400)
    await on(waiter, 'waiter'); await on(cook, 'cook'); await on(owner, 'owner')
    const take = async () => { await settled(); await settled(); return got.splice(0).sort() }
    const g = await guest(); await take(); await g.ok('/guest/call', { kind: 'water' }); expect(await take()).toEqual(['owner: Table 1', 'waiter: Table 1']); await g.ok('/guest/call', { kind: 'water' }); expect(await take()).toEqual([])
    const v = (await state()).visits[0].id; await owner.ok(`/staff/visit/${v}/order`, { items: [{ dishId: tea, size: null, qty: 2 }] }); const [c] = await take(); expect(c).toMatch(/^cook: Order \d+, Table 1$/)
    const item = (await state()).visits[0].orders[0].items[0].id; await cook.ok('/staff/item/' + item, { status: 'ready' }); expect(await take()).toEqual(['owner: Table 1: food is ready', 'waiter: Table 1: food is ready'])
    // Somebody is clocked in now, so the waiter on a day off is left alone.
    await cook.ok('/staff/clock', { in: true }); gone = 'https://fcm.googleapis.com/fcm/send/owner'; await g.ok('/guest/call', { kind: 'napkins' }); expect(await take()).toEqual([]); expect(await ctx.db.all('SELECT endpoint FROM pushes')).toHaveLength(2)
    await waiter.ok('/staff/push/off', { endpoint: 'https://fcm.googleapis.com/fcm/send/waiter' }); expect(await ctx.db.all('SELECT endpoint FROM pushes')).toHaveLength(1)
  })
  it('only go to real push services', () => { for (const [u, ok] of [['https://web.push.apple.com/x', true], ['https://updates.push.services.mozilla.com/x', true], ['https://push.apple.com.evil.com/x', false], ['http://fcm.googleapis.com/x', false], ['https://fcm.googleapis.com:8443/x', false], ['nope', false]] as const) expect(isPushService(u)).toBe(ok) })
})

describe('orders taken without internet', () => {
  it('arrive once, open the table and name what sold out', async () => {
    const tea = await dish('Tea', 300), cake = await dish('Cake', 500), t = (await state()).tables[0], b = { ref: 'abcdefgh1', tableId: t.id, visitId: null, guests: 3, items: [{ dishId: tea, size: null, qty: 2 }, { dishId: cake, size: null, qty: 1 }] }
    await owner.ok('/staff/soldout', { dishId: cake, soldOut: true }); expect(await owner.ok('/staff/late-order', b)).toEqual({ missing: ['Cake'] })
    expect(await owner.ok('/staff/late-order', b)).toEqual({ missing: [] }); let s = await state(); expect(s.visits).toHaveLength(1); expect(s.visits[0]).toMatchObject({ guests: 3 }); expect(s.visits[0].orders.map(o => o.items.map(i => [i.name, i.qty, i.status]))).toEqual([[['Tea', 2, 'cooking']]])
    await Promise.all([1, 2].map(() => owner.req('/staff/late-order', { ...b, ref: 'abcdefgh2', items: [b.items[0]] }))); s = await state(); expect(s.visits[0].orders).toHaveLength(2)
    expect((await owner.req('/staff/late-order', { ...b, ref: 'abcdefgh3', items: [b.items[1]] })).s).toBe(409); expect((await (await hire('kitchen')).req('/staff/late-order', b)).s).toBe(403)
  })
})

describe('a cook who speaks', () => {
  it.each([['Order 12 ready', { do: 'ready', n: 12 }], ['order twelve is ready', { do: 'ready', n: 12 }], ['order one hundred and twelve ready', { do: 'ready', n: 112 }], ['order one twelve ready', { do: 'ready', n: 112 }], ['order 1 1 2 ready', { do: 'ready', n: 112 }], ['order twenty three done', { do: 'ready', n: 23 }], ['12 ready', { do: 'ready', n: 12 }], ['Order #7 ready.', { do: 'ready', n: 7 }],
    ['order 12 five more minutes', { do: 'delay', n: 12, minutes: 5 }], ['order 12, 10 minutes', { do: 'delay', n: 12, minutes: 10 }], ['order 12 is late', { do: 'delay', n: 12, minutes: 5 }], ['ten more minutes for order 12', { do: 'delay', n: 12, minutes: 10 }], ['read order 12', { do: 'read', n: 12 }],
    ['table four ready', { do: 'ready', n: 4, table: true }], ['table 4 five minutes', { do: 'delay', n: 4, minutes: 5, table: true }], ['is table 4 ready', null], ['is order 12 ready', null],
    ['order 12 is not ready', null], ['are the 2 naans for that table ready yet', null], ['order ready', null], ['we have 3 left', null], ['', null]] as const)('%s', (text, what) => expect(understand(text)).toEqual(what))
})
