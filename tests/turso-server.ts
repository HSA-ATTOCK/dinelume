import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** A small stand-in that speaks Turso's own protocol (Hrana 2 over HTTP), so the tests use the real client without an account. */
export async function tursoServer() {
  const dir = mkdtempSync(join(tmpdir(), 'turso-')), open = new Map<string, DatabaseSync>(), texts = new WeakMap<DatabaseSync, Map<number, string>>()
  const connect = () => { const d = new DatabaseSync(join(dir, 'x.db')); d.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=0;'); texts.set(d, new Map()); return d }
  const put = (v: any) => v === null ? { type: 'null' } : typeof v === 'string' ? { type: 'text', value: v } : v instanceof Uint8Array ? { type: 'blob', base64: Buffer.from(v).toString('base64') } : Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v }
  const take = (v: any) => v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.type === 'blob' ? Buffer.from(v.base64, 'base64') : v.value
  let trips = 0, next = 0
  const run = async (d: DatabaseSync, s: any) => {
    for (let i = 0; ; i++) try {
      const st = d.prepare(s.sql ?? texts.get(d)!.get(s.sql_id)!), cols = st.columns().map(c => c.name), before = Number(d.prepare('SELECT total_changes() n').get()!.n)
      st.setReturnArrays(true)
      const rows = st.all(...(s.args ?? []).map(take)) as unknown as any[][]
      return { cols: cols.map(name => ({ name })), rows: rows.map(r => r.map(put)), affected_row_count: Number(d.prepare('SELECT changes() c, total_changes() n').get()!.n) === before ? 0 : Number(d.prepare('SELECT changes() c').get()!.c), last_insert_rowid: null }
    } catch (e) { if (!/locked|busy/.test(String(e)) || i > 900) throw e; await new Promise(r => setTimeout(r, 5)) }
  }
  const server = createServer(async (req, res) => {
    let text = ''; for await (const x of req) text += x
    if (req.method !== 'POST') return void res.writeHead(200).end()
    trips++
    const b = JSON.parse(text), d = b.baton ? open.get(b.baton)! : connect(), results: any[] = []
    let closed = false
    for (const q of b.requests) try {
      let response: any = { type: q.type }
      if (q.type === 'close') closed = true
      else if (q.type === 'store_sql') texts.get(d)!.set(q.sql_id, q.sql)
      else if (q.type === 'close_sql') texts.get(d)!.delete(q.sql_id)
      else if (q.type === 'execute') response.result = await run(d, q.stmt)
      else if (q.type === 'get_autocommit') response.is_autocommit = !d.isTransaction
      else if (q.type === 'batch') {
        const ok: any[] = [], bad: any[] = []
        const may = (c: any): boolean => !c ? true : c.type === 'ok' ? !!ok[c.step] : c.type === 'error' ? !!bad[c.step] : c.type === 'not' ? !may(c.cond) : c.type === 'and' ? c.conds.every(may) : c.type === 'or' ? c.conds.some(may) : !d.isTransaction
        for (const s of q.batch.steps) { let r = null, e = null; if (may(s.condition)) try { r = await run(d, s.stmt) } catch (x) { e = { message: (x as Error).message } } ok.push(r); bad.push(e) }
        response.result = { step_results: ok, step_errors: bad }
      } else throw new Error('Not supported here: ' + q.type)
      results.push({ type: 'ok', response })
    } catch (e) { results.push({ type: 'error', error: { message: (e as Error).message } }) }
    let baton: string | null = null
    if (b.baton) open.delete(b.baton)
    if (closed) d.close(); else open.set(baton = String(++next), d)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ baton, base_url: null, results }))
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, trips: () => trips,
    stop: async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); for (const d of open.values()) d.close(); rmSync(dir, { recursive: true, force: true }) },
  }
}
