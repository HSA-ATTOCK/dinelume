import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { makeDb, migrate, type Conn, type Db } from './db.ts'

/** A database in one file, for a server that keeps running. */
export async function openFile(path: string): Promise<Db> {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const d = new DatabaseSync(path)
  d.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;')
  const cache = new Map<string, ReturnType<DatabaseSync['prepare']>>()
  const st = (s: string) => { let p = cache.get(s); if (!p) cache.set(s, (p = d.prepare(s))); return p }
  const query: Conn['query'] = async (s, a) => {
    if (/^\s*(SELECT|WITH)|\bRETURNING\b/i.test(s)) return { rows: st(s).all(...a), changes: 0 }
    return { rows: [], changes: Number(st(s).run(...a).changes) }
  }
  const all = async (f: () => Promise<unknown>) => { d.exec('BEGIN IMMEDIATE'); try { await f(); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e } }
  const open: Conn = { query, batch: async l => { for (const [s, ...a] of l) await query(s, a) } }
  // There is one connection, so while a transaction is open everybody else waits in line.
  let line: Promise<unknown> = Promise.resolve()
  const turn = <T>(f: () => Promise<T>) => { const r = line.then(f); line = r.catch(() => {}); return r }
  const db = makeDb({
    query: (s, a) => turn(() => query(s, a)),
    batch: l => turn(() => all(() => open.batch(l))),
    begin: f => turn(async () => { let r!: Awaited<ReturnType<typeof f>>; await all(async () => { r = await f(open) as typeof r }); return r }),
    close: () => d.close(),
  })
  await migrate(db)
  return db
}
