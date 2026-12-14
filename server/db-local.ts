import { mkdirSync } from 'node:fs'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { makeDb, migrate, type Conn, type Db } from './db.ts'

const parsers = { 20: Number, 1700: Number }
/** Postgres built into this program, kept in a folder. The same database as Supabase, with nothing to install. */
export async function openLocal(folder?: string): Promise<Db> {
  if (folder) mkdirSync(folder, { recursive: true })
  const d = await PGlite.create({ dataDir: folder, parsers })
  const on = (x: PGlite | Transaction): Conn => ({
    query: async (s, a) => { const r = await x.query<any>(s, a, { parsers }); return { rows: r.rows, changes: r.affectedRows ?? 0 } },
    script: async s => { await x.exec(s) },
  })
  const db = makeDb({ ...on(d), begin: f => d.transaction(t => f(on(t))) as ReturnType<typeof f>, close: () => d.close() })
  await migrate(db)
  return db
}
