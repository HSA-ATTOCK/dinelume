import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { CountedLimiter, CountedLive, MemoryLimiter, OpenLive, type Ctx } from '../server/core.ts'
import { TABLES, type Db } from '../server/db.ts'
import { openLocal } from '../server/db-local.ts'
import type { Letter } from '../server/mail.ts'
import type { Reader } from '../server/menu-photo.ts'
import { openSupabase } from '../server/db-supabase.ts'

export const hosted = process.env.TEST_DB === 'hosted'
/** Set TEST_DATABASE_URL to an empty Postgres to run the hosted tests against a real server. Everything in it is wiped. */
const real = process.env.TEST_DATABASE_URL
let trips = 0
async function open(): Promise<Db> {
  if (!hosted) return openLocal()
  let url = real
  if (!url) { const s = new PGLiteSocketServer({ db: await PGlite.create(), port: 0, host: '127.0.0.1' }); await s.start(); url = `postgres://postgres:postgres@${s.getServerConn()}/postgres` }
  const db = await openSupabase(url, real ? 5 : 1)
  return { ...db, all: (...a) => (trips++, db.all(...a)), get: (...a) => (trips++, db.get(...a)), run: (...a) => (trips++, db.run(...a)), batch: l => (trips++, db.batch(l)) }
}
let shared: Promise<Db> | undefined
/** Emails the tests would have sent. */
export const sent: Letter[] = []
/** What a photo of a menu says in the tests, so nothing is sent to Claude. */
export const menu: { page: Awaited<ReturnType<Reader>> } = { page: { sections: [] } }
let busy: Promise<unknown>[] = []
/** Waits until everything that goes on after an answer has finished. */
export const settled = async () => { while (busy.length) { const b = busy; busy = []; await Promise.all(b) } }
/** An empty server setup: the one-computer kind or the Vercel kind, so every test runs against both. */
export async function testCtx(): Promise<{ ctx: Ctx; stop: () => Promise<void>; trips: () => number }> {
  const db = await (shared ??= open()), rest = { demo: true, secure: false, trustProxy: false, post: { send: async (l: Letter) => { sent.push(l) } }, site: 'https://x.test', read: async () => menu.page, later: (p: Promise<unknown>) => { busy.push(p) } }
  sent.length = 0
  await db.batch([[`TRUNCATE ${TABLES.join(',')} CASCADE`]])
  return { ctx: hosted ? { db, live: new CountedLive(db), limit: new CountedLimiter(db), ...rest } : { db, live: new OpenLive(), limit: new MemoryLimiter(), ...rest }, stop: settled, trips: () => trips }
}
