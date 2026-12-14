import type { Hono } from 'hono'
import { generateVAPIDKeys, sendNotification, type PushSubscription, type RequestOptions } from 'web-push'
import { z } from 'zod'
import type { Role } from '../shared/types.ts'
import { HOME } from '../shared/config.ts'
import type { FloorPlan } from '../shared/floor.ts'
import { Fail, type Ctx, type Row } from './core.ts'
import { body, str, type Env } from './input.ts'
import type { Tools } from './owner.ts'

/** One alert on the lock screen. A newer one with the same tag takes the place of the older one. */
export interface Alert { title: string; body: string; url: string; tag: string }
interface Keys { publicKey: string; privateKey: string }
const kept = new WeakMap<Ctx, Promise<Keys>>()
async function loadKeys(c: Ctx): Promise<Keys> {
  const read = async () => (await c.db.get("SELECT value FROM options WHERE key='push_keys'"))?.value as string | undefined
  let v = await read()
  if (!v) { await c.db.run("INSERT INTO options(key,value) VALUES('push_keys',?) ON CONFLICT DO NOTHING", JSON.stringify(generateVAPIDKeys())); v = (await read())! }
  return JSON.parse(v)
}
/** The key pair that proves alerts come from this server. It is made once and kept in the database, where only this server can read it. */
export function keysOf(c: Ctx) {
  let k = kept.get(c)
  if (!k) { k = loadKeys(c); kept.set(c, k); k.catch(() => kept.delete(c)) }
  return k
}
/** Only the push services browsers really use, so this server never calls an address somebody made up. */
export const isPushService = (s: string) => { const u = URL.canParse(s) ? new URL(s) : null; return !!u && u.protocol === 'https:' && !u.port && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname) }

type Send = (to: PushSubscription, text: string, o: RequestOptions) => Promise<unknown>
let send: Send = sendNotification
/** Tests listen here, so nothing leaves the computer. */
export const sendWith = (f: Send) => { send = f }

/**
 * Wakes the phones of the people an event is for, after the answer has gone out. While somebody is clocked in, staff on their day off
 * are left alone. Owners and managers always hear, because they rarely clock in.
 */
export function alertStaff(ctx: Ctx, rid: string, roles: Role[], write: () => Alert | null | Promise<Alert | null>, uid: string | null = null) {
  ctx.later((async () => {
    const working = 'SELECT 1 FROM clock k WHERE k.rid=p.rid AND k.ended IS NULL'
    const list = await ctx.db.all(`SELECT p.* FROM pushes p JOIN users u ON u.id=p.uid WHERE p.rid=? AND u.role IN(${roles.map(() => '?').join(',')}) AND (?::text IS NULL OR p.uid=?) AND (u.role IN('owner','manager') OR ?::text IS NOT NULL OR EXISTS(${working} AND k.uid=p.uid) OR NOT EXISTS(${working}))`, rid, ...roles, uid, uid, uid)
    const a = list.length ? await write() : null; if (!a) return
    const k = await keysOf(ctx), text = JSON.stringify(a), subject = ctx.site.startsWith('https:') ? ctx.site : HOME
    await Promise.all(list.map(p => send({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, text, { TTL: 600, urgency: 'high', timeout: 8000, vapidDetails: { subject, ...k } }).catch(async e => {
      // The phone turned alerts off, or the app is gone.
      if ([404, 410].includes(e?.statusCode)) await ctx.db.run('DELETE FROM pushes WHERE endpoint=?', p.endpoint)
      else console.error('An alert did not go out', e?.statusCode ?? '', String(e?.body || e?.message || e).slice(0, 200))
    })))
  })().catch(e => console.error('Alerts did not go out', e)))
}

const HALL: Role[] = ['owner', 'manager', 'waiter']
/** "Table 4", or who a takeaway is for. */
async function placeOf(ctx: Ctx, row: Row, vid: string) {
  const v = await ctx.db.get('SELECT v.tids,t.name,t.delivery FROM visits v LEFT JOIN takeaway t ON t.vid=v.id WHERE v.id=?', vid), plan = JSON.parse(row.floor) as FloorPlan
  return { away: v?.name ? { delivery: !!v.delivery } : null, name: v?.name ? `${v.delivery ? 'Delivery' : 'Takeaway'} for ${v.name}` : `Table ${(JSON.parse(v?.tids ?? '[]') as string[]).map(t => plan.tables.find(x => x.id === t)?.label ?? '?').join(' + ')}` }
}
/** `new` waits for a yes from the staff, `cook` is for the kitchen, and `ready` for whoever brings it. */
export const alertOrder = (ctx: Ctx, row: Row, oid: string, what: 'new' | 'cook' | 'ready') => ctx.later((async () => {
  const o = await ctx.db.get('SELECT * FROM orders WHERE id=?', oid); if (!o) return
  // An order for later reaches the kitchen screen when it is time to start.
  if (what === 'cook' && o.accepted > Date.now() + 60e3) return
  const place = await placeOf(ctx, row, o.vid), items = await ctx.db.all("SELECT qty,name,status FROM items WHERE oid=? AND status!='cancelled' ORDER BY seq", oid), list = items.filter(i => what !== 'ready' || i.status === 'ready').map(i => `${i.qty} ${i.name}`).join(', ')
  if (!list) return
  const tag = `${what}:${oid}`
  if (what === 'cook') return alertStaff(ctx, row.id, ['kitchen'], () => ({ title: `Order ${o.number}, ${place.name}`, body: list, url: '/app/kitchen', tag }))
  const all = items.every(i => i.status !== 'cooking'), url = place.away ? '/app/takeaway' : '/app/floor'
  alertStaff(ctx, row.id, HALL, () => ({ title: what === 'new' ? `New order, ${place.name}` : `${place.name}: food is ready`, body: list, url, tag }))
  if (what === 'ready' && all && place.away?.delivery) alertStaff(ctx, row.id, ['driver'], () => ({ title: 'Ready to deliver', body: `${place.name}: ${list}`, url: '/app/deliveries', tag }))
})().catch(e => console.error('An alert could not be written', e)))
const WANT: Record<string, string> = { waiter: 'asks for a waiter', water: 'would like water', napkins: 'would like napkins', bill: 'wants the bill', pay: 'wants to pay' }
export const alertTable = (ctx: Ctx, row: Row, vid: string, what: string) => alertStaff(ctx, row.id, HALL, async () => { const p = await placeOf(ctx, row, vid); return { title: p.name, body: `${p.name} ${WANT[what] ?? 'needs something'}.`, url: '/app/floor', tag: `${what}:${vid}` } })
export const alertHall = (ctx: Ctx, rid: string, a: Alert) => alertStaff(ctx, rid, HALL, () => a)

export function pushRoutes(st: Hono<Env>, { ctx }: Tools) {
  const { db } = ctx
  st.get('/push', async c => c.json({ key: (await keysOf(ctx)).publicKey }))
  st.post('/push', async c => {
    const b = await body(c, z.object({ endpoint: str(1000, 10).refine(isPushService, 'This browser cannot get alerts.'), p256dh: str(200, 20), auth: str(60, 8) })), u = c.get('user')
    await db.run('INSERT INTO pushes(endpoint,rid,uid,p256dh,auth,created) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET rid=excluded.rid,uid=excluded.uid,p256dh=excluded.p256dh,auth=excluded.auth,created=excluded.created', b.endpoint, c.get('rid'), u.id, b.p256dh, b.auth, Date.now())
    // Old phones do not pile up.
    await db.run('DELETE FROM pushes WHERE uid=? AND endpoint NOT IN(SELECT endpoint FROM pushes WHERE uid=? ORDER BY created DESC LIMIT 10)', u.id, u.id)
    return c.json({ ok: true })
  })
  st.post('/push/off', async c => { const b = await body(c, z.object({ endpoint: str(1000, 1) })); await db.run('DELETE FROM pushes WHERE endpoint=? AND uid=?', b.endpoint, c.get('user').id); return c.json({ ok: true }) })
  /** Waits a moment, so there is time to lock the phone and see it arrive. */
  st.post('/push/test', async c => {
    const u = c.get('user'), rid = c.get('rid'), title = c.get('r').name
    await ctx.limit.check('push:' + u.id, 10, 600e3)
    if (!await db.get('SELECT 1 FROM pushes WHERE uid=? AND rid=?', u.id, rid)) throw new Fail(409, 'Turn alerts on first.')
    ctx.later(new Promise<void>(done => setTimeout(done, 5000)).then(() => alertStaff(ctx, rid, [u.role], () => ({ title, body: 'Alerts work on this phone.', url: '/app', tag: 'test' }), u.id)))
    return c.json({ ok: true })
  })
}
