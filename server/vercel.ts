import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { getRequestListener } from '@hono/node-server'
import { createApp } from './app.ts'
import { CountedLimiter, CountedLive, type Ctx } from './core.ts'
import { migrate } from './db.ts'
import { openTurso } from './db-turso.ts'
import { ensurePlatform, seedDemo } from './setup.ts'
import { siteHead } from './site.ts'

/** The whole server as one Vercel function. Nothing is kept here: all data lives in Turso. */
const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8')

async function start() {
  const url = process.env.TURSO_DATABASE_URL; if (!url) return null
  const db = openTurso(url, process.env.TURSO_AUTH_TOKEN)
  const ctx: Ctx = { db, live: new CountedLive(db), limit: new CountedLimiter(db), demo: process.env.DEMO !== 'off', secure: true, trustProxy: true }
  await migrate(db)
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: pass } = process.env
  if (email && pass && pass.length >= 8) await ensurePlatform(ctx, email, pass)
  if (ctx.demo) await seedDemo(ctx, Infinity).catch(e => console.error('The demo could not be filled', e))
  return { ctx, api: getRequestListener(createApp(ctx).fetch) }
}
let ready: ReturnType<typeof start> | undefined

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? '/').split('?')[0], isApi = /^\/(api|uploads)\//.test(path)
  // A failed start is tried again on the next request.
  const app = await (ready ??= start()).catch(e => { console.error(e); ready = undefined; return null })
  if (isApi) {
    if (app) return app.api(req, res)
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return void res.end(JSON.stringify({ error: process.env.TURSO_DATABASE_URL ? 'The database did not answer. Try again in a moment.' : 'No database is connected yet. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel, then deploy again.' }))
  }
  const html = app ? await siteHead(app.ctx, path, `https://${req.headers.host}`, page).catch(() => page) : page
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(html)
}
