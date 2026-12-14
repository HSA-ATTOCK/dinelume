import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { Db, Row } from './db.ts'
import type { Post } from './mail.ts'
import type { Ai } from './ai.ts'
import { LANG_CODES, type Restaurant, type Settings } from '../shared/types.ts'
export type { Db, Row }

export const id = () => randomBytes(9).toString('base64url')
export const token = () => randomBytes(24).toString('base64url')
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export function hashPass(p: string) { const s = randomBytes(16); return s.toString('hex') + ':' + scryptSync(p, s, 32).toString('hex') }
export function checkPass(p: string, stored: string) {
  const [s, h] = stored.split(':')
  return timingSafeEqual(scryptSync(p, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'))
}

export class Fail extends Error { constructor(public status: 400 | 401 | 402 | 403 | 404 | 409 | 429, message: string) { super(message) } }

/** Tells open screens that something changed. */
export interface Live {
  emit(topic: string, kind: string): Promise<void>
  /** Answers one screen's request to be kept up to date. */
  stream(topics: string[], wants: (topic: string, kind: string) => boolean, lastId: string | undefined): Promise<Response>
}
const SSE = { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }

/** For one server that keeps running: each screen holds a connection open and hears at once. */
export class OpenLive implements Live {
  private subs = new Map<string, Set<(kind: string) => void>>()
  private on(topic: string, f: (kind: string) => void) {
    let s = this.subs.get(topic); if (!s) this.subs.set(topic, (s = new Set()))
    s.add(f)
    return () => { s.delete(f); if (!s.size) this.subs.delete(topic) }
  }
  async emit(topic: string, kind: string) { this.subs.get(topic)?.forEach(f => f(kind)) }
  async stream(topics: string[], wants: (topic: string, kind: string) => boolean) {
    let stop = () => {}
    const enc = new TextEncoder()
    const s = new ReadableStream({
      start: ctl => {
        const send = (t: string) => { try { ctl.enqueue(enc.encode(t)) } catch { stop() } }
        const offs = topics.map(t => this.on(t, k => { if (wants(t, k)) send(`data: ${k}\n\n`) }))
        const beat = setInterval(() => send(': hi\n\n'), 20000)
        stop = () => { clearInterval(beat); offs.forEach(f => f()) }
        send('retry: 1500\ndata: hello\n\n')
      },
      cancel: () => stop(),
    })
    return new Response(s, { headers: SSE })
  }
}

/**
 * For many short-lived servers, such as Vercel: changes are counted in the database, so it does not matter which server hears about them.
 * Each answer ends at once. The browser asks again after a moment and sends back the counts it saw last.
 */
export class CountedLive implements Live {
  constructor(private db: Db, private every = 2500) {}
  async emit(topic: string, kind: string) {
    await this.db.run('INSERT INTO changes(topic,kind,n,at) VALUES(?,?,1,?) ON CONFLICT(topic,kind) DO UPDATE SET n=changes.n+1,at=excluded.at', topic, kind, Date.now())
  }
  async stream(topics: string[], wants: (topic: string, kind: string) => boolean, lastId: string | undefined) {
    const rows = (await this.db.all(`SELECT topic,kind,n FROM changes WHERE topic IN (${topics.map(() => '?').join(',')})`, ...topics)).filter(x => wants(x.topic, x.kind))
    const seen = lastId === undefined ? null : new Map(lastId.split(',').map(x => x.split('=') as [string, string]))
    const kinds = seen ? [...new Set(rows.filter(x => seen.get(`${x.topic}/${x.kind}`) !== String(x.n)).map(x => x.kind as string))] : ['hello']
    // "-" keeps the id from being empty, because an empty one tells the browser to forget it.
    const at = ['-', ...rows.map(x => `${x.topic}/${x.kind}=${x.n}`)].join(',')
    return new Response(`retry: ${this.every}\n${kinds.map(k => `id: ${at}\ndata: ${k}\n\n`).join('') || `: hi\n\n`}`, { headers: SSE })
  }
}

const slowDown = () => new Fail(429, 'Too many tries. Wait a few minutes and try again.')
export interface Limiter { check(key: string, max: number, ms: number): Promise<void>; clear(key: string): Promise<void> }
export class MemoryLimiter implements Limiter {
  private hits = new Map<string, { n: number; until: number }>()
  async check(key: string, max: number, ms: number) {
    const now = Date.now()
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (v.until < now) this.hits.delete(k)
    const h = this.hits.get(key)
    if (!h || h.until < now) { this.hits.set(key, { n: 1, until: now + ms }); return }
    if (++h.n > max) throw slowDown()
  }
  async clear(key: string) { this.hits.delete(key) }
}
/** Shared by all servers, so nobody gets more tries by landing on another one. Keys are hashed because they hold addresses. */
export class CountedLimiter implements Limiter {
  constructor(private db: Db) {}
  async check(key: string, max: number, ms: number) {
    const now = Date.now()
    const h = await this.db.get('INSERT INTO limits(key,n,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=CASE WHEN limits.until<? THEN 1 ELSE limits.n+1 END,until=CASE WHEN limits.until<? THEN excluded.until ELSE limits.until END RETURNING n', sha(key), now + ms, now, now)
    if (h!.n > max) throw slowDown()
  }
  async clear(key: string) { await this.db.run('DELETE FROM limits WHERE key=?', sha(key)) }
}
/** Throws out what nobody needs any more. */
export async function tidy(db: Db) {
  const now = Date.now()
  await db.batch([['DELETE FROM sessions WHERE expires<?', now], ['DELETE FROM limits WHERE until<?', now], ['DELETE FROM resets WHERE expires<?', now], ['DELETE FROM changes WHERE at<?', now - 3 * 86400e3]])
}

export const DEFAULT_SETTINGS: Settings = {
  taxPct: 0, servicePct: 0, open: '12:00', close: '23:00', tz: 'UTC', wifiName: '', wifiPass: '', autoAccept: false,
  stations: ['Kitchen', 'Drinks'], rewardThreshold: 200, rewardDishId: null, bookingMinutes: 90, address: '', phone: '',
  closedDays: [], closedDates: [], queueOn: true, happy: { on: false, name: 'Happy hour', from: '16:00', to: '18:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 20, categories: [] },
  takeawayOn: false, takeawayLead: 20, langs: LANG_CODES, rewardMode: 'points', rewardVisits: 9, alerts: true, alertEmail: '', summary: true,
  deliveryOn: false, deliveryDrive: 20, areas: [], tips: 'shared', birthdayOn: false, birthdayPct: 20, google: '',
  winbackOn: false, winbackDays: 45, winbackPct: 15, waiterOn: true,
}
export const toRestaurant = (r: Row): Restaurant => ({
  id: r.id, slug: r.slug, name: r.name, tagline: r.tagline, color: r.color, currency: r.currency, logo: r.logo,
  status: r.status, trialEnds: r.trial_ends, settings: { ...DEFAULT_SETTINGS, ...JSON.parse(r.settings) }, demo: !!r.demo,
})
export function blockedReason(r: Restaurant): string | null {
  if (r.status === 'pending' || r.status === 'declined') return 'This restaurant is not open yet.'
  if (r.status === 'paused') return 'This restaurant is paused.'
  if (r.status === 'trial' && r.trialEnds < Date.now()) return 'The free trial has ended.'
  return null
}
export interface Ctx {
  db: Db; live: Live; limit: Limiter; demo: boolean; secure: boolean; trustProxy: boolean
  /** Sends emails. Null until a mailbox is set up, and then everything else works without them. */
  post: Post | null
  /** Asks Gemini. Null until there is a key. */
  ai: Ai | null
  /** The address links in emails start with, such as https://example.com. */
  site: string
  /** Keeps the server awake for work that goes on after the answer. */
  later: (p: Promise<unknown>) => void
}
