import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { waitUntil } from '@vercel/functions'
import { getRequestListener } from '@hono/node-server'
import { createApp } from './app.ts'
import { CountedLimiter, CountedLive, type Ctx } from './core.ts'
import { openPost } from './mail.ts'
import { openSupabase } from './db-supabase.ts'
import { HOME } from '../shared/config.ts'
import { openReader } from './menu-photo.ts'
import { ensurePlatform, seedDemo } from './setup.ts'
import { siteHead } from './site.ts'

/** The whole server as one Vercel function. Nothing is kept here: all data lives in Supabase. */
const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8')

// POSTGRES_URL is the name Supabase's own Vercel connection uses.
const address = () => process.env.DATABASE_URL || process.env.POSTGRES_URL
async function start(host: string | undefined) {
  const url = address(); if (!url) return null
  const db = await openSupabase(url)
  // Restaurants can have their own web addresses here, so links in emails cannot use whichever address the first visitor came to.
  const site = (process.env.SITE_URL || (process.env.VERCEL_ENV === 'production' ? HOME : `https://${host}`)).replace(/\/$/, '')
  const ctx: Ctx = { db, live: new CountedLive(db), limit: new CountedLimiter(db), demo: process.env.DEMO !== 'off', secure: true, trustProxy: true, post: openPost(process.env), read: openReader(process.env), site, later: p => waitUntil(p) }
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: pass } = process.env
  if (email && pass && pass.length >= 8) await ensurePlatform(ctx, email, pass)
  if (ctx.demo) await seedDemo(ctx, Infinity).catch(e => console.error('The demo could not be filled', e))
  return { ctx, api: getRequestListener(createApp(ctx).fetch) }
}
let ready: ReturnType<typeof start> | undefined

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? '/').split('?')[0], isApi = /^\/(api|uploads)\//.test(path)
  // A failed start is tried again on the next request.
  const app = await (ready ??= start(req.headers.host)).catch(e => { console.error(e); ready = undefined; return null })
  if (isApi) {
    if (app) return app.api(req, res)
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return void res.end(JSON.stringify({ error: address() ? 'The database did not answer. Try again in a moment.' : 'No database is connected yet. Add DATABASE_URL from Supabase in Vercel, then deploy again.' }))
  }
  const html = app ? await siteHead(app.ctx, path, `https://${req.headers.host}`, page).catch(() => page) : page
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(html)
}
