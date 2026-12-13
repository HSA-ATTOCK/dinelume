import { CountedLimiter, CountedLive, MemoryLimiter, OpenLive, type Ctx } from '../server/core.ts'
import { migrate } from '../server/db.ts'
import { openFile } from '../server/db-file.ts'
import { openTurso } from '../server/db-turso.ts'
import { tursoServer } from './turso-server.ts'

export const onTurso = process.env.TEST_DB === 'turso'
/** A fresh, empty server setup: the one-computer kind or the Vercel kind, so every test runs against both. */
export async function testCtx(): Promise<{ ctx: Ctx; stop: () => Promise<void>; trips: () => number }> {
  const rest = { demo: true, secure: false, trustProxy: false }
  if (!onTurso) { const db = await openFile(':memory:'); return { ctx: { db, live: new OpenLive(), limit: new MemoryLimiter(), ...rest }, stop: async () => db.close(), trips: () => 0 } }
  const s = await tursoServer(), db = openTurso(s.url); await migrate(db)
  return { ctx: { db, live: new CountedLive(db), limit: new CountedLimiter(db), ...rest }, stop: async () => { db.close(); await s.stop() }, trips: s.trips }
}
