import pg from 'pg'
import { makeDb, migrate, type Conn, type Db, type Val } from './db.ts'
import { SUPABASE_CA } from './supabase-ca.ts'

const types = { getTypeParser: (oid: number, format?: any) => (oid === 20 || oid === 1700 ? Number : pg.types.getTypeParser(oid, format)) } as pg.CustomTypesConfig
/** Supabase, or any other Postgres. Works through Supabase's connection pooler, so many short-lived servers can share it. */
export async function openSupabase(address: string, max = 5): Promise<Db> {
  const u = new URL(address), near = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname), ours = /\.supabase\.(com|co)$/.test(u.hostname)
  // The connection is always encrypted and checked, so any weaker wish in the address is dropped.
  u.search = ''
  const pool = new pg.Pool({ connectionString: u.href, max, types, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000, allowExitOnIdle: true, ssl: near ? false : { rejectUnauthorized: true, ...(ours ? { ca: SUPABASE_CA } : {}) } })
  pool.on('error', e => console.error('A resting database connection was lost', e.message))
  const ask = async (x: pg.PoolClient, s: string, a: Val[]) => {
    const r = await x.query(s, a.map(v => (v instanceof Uint8Array ? Buffer.from(v) : v)))
    return { rows: r.rows, changes: r.rowCount ?? 0 }
  }
  // A server that was asleep may wake up with dead connections, so one that has rested is tried out before it is used.
  const used = new WeakMap<pg.PoolClient, number>()
  const take = async (): Promise<pg.PoolClient> => {
    for (;;) {
      const c = await pool.connect(), last = used.get(c)
      if (last === undefined || Date.now() - last < 3000) return c
      try { await c.query('SELECT 1'); return c } catch { c.release(true) }
    }
  }
  const give = (c: pg.PoolClient, broken = false) => { used.set(c, Date.now()); c.release(broken) }
  const once = async <T>(f: (c: pg.PoolClient) => Promise<T>) => {
    const c = await take()
    try { const r = await f(c); give(c); return r } catch (e) { give(c, !(e instanceof pg.DatabaseError)); throw e }
  }
  const db = makeDb({
    query: (s, a) => once(c => ask(c, s, a)),
    script: s => once(async c => { await c.query(s) }),
    async begin(f) {
      const c = await take()
      // One connection answers one question at a time.
      let line: Promise<unknown> = Promise.resolve()
      const turn = <T>(g: () => Promise<T>) => { const r = line.then(g); line = r.catch(() => {}); return r }
      const conn: Conn = { query: (s, a) => turn(() => ask(c, s, a)), script: s => turn(async () => { await c.query(s) }) }
      try { await c.query('BEGIN'); const r = await f(conn); await turn(() => c.query('COMMIT')); give(c); return r }
      catch (e) { const ok = await turn(() => c.query('ROLLBACK')).then(() => true, () => false); give(c, !ok); throw e }
    },
    close: () => pool.end(),
  })
  await migrate(db)
  return db
}
