import { createClient, type InStatement, type ResultSet } from '@libsql/client/web'
import { makeDb, type Conn, type Db, type Row, type Stmt } from './db.ts'

const rowsOf = (r: ResultSet) => r.rows.map(x => Object.fromEntries(r.columns.map((c, i) => [c, x[i]])) as Row)
const toStmt = ([sql, ...args]: Stmt): InStatement => ({ sql, args })
/** A hosted Turso database, reached over the internet. Works from servers that keep nothing themselves. */
export function openTurso(url: string, authToken?: string): Db {
  const d = createClient({ url, authToken, intMode: 'number' })
  const on = (x: { execute(s: InStatement): Promise<ResultSet> }, batch: Conn['batch']): Conn => ({
    query: async (sql, args) => { const r = await x.execute({ sql, args }); return { rows: rowsOf(r), changes: r.rowsAffected } }, batch,
  })
  return makeDb({
    ...on(d, async l => { await d.batch(l.map(toStmt), 'write') }),
    async begin(f) {
      const t = await d.transaction('write')
      try { const r = await f(on(t, async l => { await t.batch(l.map(toStmt)) })); await t.commit(); return r }
      finally { t.close() }
    },
    close: () => d.close(),
  })
}
