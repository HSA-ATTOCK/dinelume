import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import type { Ctx } from '../server/core.ts'
import { seedDemo } from '../server/setup.ts'
import { hosted, testCtx } from './ctx.ts'

let ctx: Ctx, stop: () => Promise<void>, trips: () => number, one: App, two: App
type App = ReturnType<typeof createApp>
const call = async (app: App, path: string, b?: unknown, cookie = '', head: Record<string, string> = {}) => app.request('http://x' + path, { method: b === undefined ? 'GET' : 'POST', body: b === undefined ? undefined : JSON.stringify(b), headers: { 'content-type': 'application/json', host: 'x', cookie, ...head } })
const enter = async (role: string) => (await call(one, '/api/demo', { role })).headers.getSetCookie()[0].split(';')[0]

beforeEach(async () => {
  ({ ctx, stop, trips } = await testCtx())
  await seedDemo(ctx); one = createApp(ctx); two = createApp(ctx) // two servers sharing one database
})
afterEach(() => stop())

describe('when many things happen at once', () => {
  it('closes a table once and gives one stamp', async () => {
    const w = await enter('waiter'), { to } = await (await call(one, '/api/demo', { role: 'guest' })).json()
    const g = (await call(one, `/api/table/${to.slice(3)}/join`, { name: 'Aman' })).headers.getSetCookie()[0].split(';')[0]
    await call(one, '/api/guest/member', { phone: '5550001111' }, g)
    const menu = await (await call(one, '/api/guest/menu', undefined, g)).json(), s = await (await call(one, '/api/guest/state', undefined, g)).json(), vid = s.visit.id
    await call(one, `/api/staff/visit/${vid}/order`, { items: [{ dishId: menu.dishes[0].id, size: null, qty: 1 }] }, w)
    const { bill } = (await (await call(one, '/api/guest/state', undefined, g)).json()).visit
    expect((await call(one, `/api/staff/visit/${vid}/pay`, { amount: bill.remaining, tip: 0, method: 'cash' }, w)).status).toBe(200)
    const both = await Promise.all([one, two].map(a => call(a, `/api/staff/visit/${vid}/close`, {}, w)))
    expect(both.map(r => r.status).sort()).toEqual([200, 409])
    expect((await ctx.db.get("SELECT stamps,visits FROM members WHERE phone='5550001111'"))).toMatchObject({ stamps: 1, visits: 1 })
  })
  it('lets only one of two people book the same table', async () => {
    const day = new Date(Date.now() + 5 * 86400e3).toISOString().slice(0, 10), b = { date: day, time: '19:00', tableId: 't2', party: 2, name: 'Sara', phone: '5550002222' }
    const r = await Promise.all([call(one, '/api/book/anaar-house', b), call(two, '/api/book/anaar-house', b), call(one, '/api/book/anaar-house', b)])
    expect(r.map(x => x.status).sort()).toEqual([200, 409, 409])
  })
  it('undoes everything when one step fails', async () => {
    await expect(ctx.db.tx(async () => { await ctx.db.run('DELETE FROM dishes'); throw new Error('stop') })).rejects.toThrow('stop')
    await expect(ctx.db.batch([['DELETE FROM dishes'], ['INSERT INTO nowhere VALUES(1)']])).rejects.toThrow()
    expect((await ctx.db.get('SELECT COUNT(*) n FROM dishes'))!.n).toBeGreaterThan(5)
  })
  it('keeps a demo another server has just filled', async () => {
    const before = await ctx.db.get('SELECT created FROM restaurants WHERE demo=1')
    await Promise.all([seedDemo(ctx, 3600e3), seedDemo(ctx, 3600e3)])
    expect(await ctx.db.get('SELECT created FROM restaurants WHERE demo=1')).toEqual(before)
  })
})

describe('what people type', () => {
  it('is stored exactly, whichever way it is written', async () => {
    const odd = [`O'Neil? \\ "x" $1 '; DROP TABLE dishes;--`, 'a\\', "'", '\n\t؟ پنیر 🍲', '\\x41', '']
    await ctx.db.batch(odd.map((t, i) => ['INSERT INTO changes(topic,kind,n,at) VALUES(?,?,?,?)', t, 'batch', i, 1.6]))
    for (const [i, t] of odd.entries()) { await ctx.db.run('INSERT INTO changes(topic,kind,n,at) VALUES(?,?,?,?)', t, 'one', i, 2 ** 40); expect((await ctx.db.all('SELECT * FROM changes WHERE topic=? ORDER BY kind', t))).toEqual([{ topic: t, kind: 'batch', n: i, at: 2 }, { topic: t, kind: 'one', n: i, at: 2 ** 40 }]) }
  })
  it('cannot be reached through the public Supabase address', async () => {
    expect((await ctx.db.all("SELECT relname FROM pg_class WHERE relkind='r' AND relnamespace='public'::regnamespace AND NOT relrowsecurity"))).toEqual([])
  })
})

describe('photos', () => {
  it('are kept in the database and served back', async () => {
    const r = await call(one, '/api/signup', { name: 'Photo Cafe', ownerName: 'Ann', email: 'ann@example.com', password: 'longenough', currency: 'USD', tz: 'UTC', color: '#ff5a2b', phone: '5550003333', start: 'cafe' })
    await ctx.db.run("UPDATE restaurants SET status='active' WHERE status='pending'")
    const me = r.headers.getSetCookie()[0].split(';')[0], png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
    const { url } = await (await call(one, '/api/staff/upload', { data: 'data:image/png;base64,' + png.toString('base64') }, me)).json()
    const got = await call(two, url)
    expect([got.status, got.headers.get('content-type')]).toEqual([200, 'image/png']); expect(Buffer.from(await got.arrayBuffer())).toEqual(png)
    expect((await call(two, '/uploads/nothing.png')).status).toBe(404)
  })
})

describe.runIf(hosted)('on Vercel', () => {
  it('tells a screen about changes made on another server, once', async () => {
    const w = await enter('waiter'), live = async (id?: string) => (await call(one, '/api/staff/live', undefined, w, id ? { 'last-event-id': id } : {})).text(), idOf = (t: string) => /^id: (.+)$/m.exec(t)![1]
    const first = await live(); expect(first).toContain('data: hello')
    expect(await live(idOf(first))).not.toContain('data:')
    const dish = await ctx.db.get('SELECT id FROM dishes WHERE sold_out=0')
    await call(two, '/api/staff/soldout', { dishId: dish!.id, soldOut: true }, w)
    const next = await live(idOf(first)); expect(next).toContain('data: menu'); expect(next).not.toContain('hello')
    expect(await live(idOf(next))).not.toContain('data:')
  })
  it('counts password guesses across servers', async () => {
    const codes: number[] = []
    for (let i = 0; i < 10; i++) codes.push((await call(i % 2 ? one : two, '/api/login', { email: 'x@example.com', password: 'wrong-guess' })).status)
    expect(codes).toEqual([...Array(8).fill(401), 429, 429])
  })
  it('does not ask the database too often', async () => {
    const w = await enter('waiter'), a = trips(); await call(one, '/api/staff/state', undefined, w)
    const b = trips(); expect(b - a).toBeLessThanOrEqual(12)
    await seedDemo(ctx); expect(trips() - b).toBeLessThan(200)
  })
})
