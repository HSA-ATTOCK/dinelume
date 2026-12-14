import { createServer, type IncomingMessage } from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { getRequestListener } from '@hono/node-server'
import { MemoryLimiter, OpenLive, token, type Ctx } from './core.ts'
import { openLocal } from './db-local.ts'
import { openSupabase } from './db-supabase.ts'
import { createApp } from './app.ts'
import { daily } from './daily.ts'
import { openAi } from './ai.ts'
import { openPost } from './mail.ts'
import { ensurePlatform, seedDemo } from './setup.ts'
import { siteHead } from './site.ts'

const dev = process.argv.includes('--dev'), port = Number(process.env.PORT ?? 8787), data = resolve(process.env.DATA_DIR ?? 'data')
const ctx: Ctx = { db: process.env.DATABASE_URL ? await openSupabase(process.env.DATABASE_URL) : await openLocal(join(data, 'db')), live: new OpenLive(), limit: new MemoryLimiter(), demo: process.env.DEMO !== 'off', secure: process.env.SECURE_COOKIES === '1', trustProxy: !!process.env.TRUST_PROXY, post: openPost(process.env), ai: openAi(process.env), site: (process.env.SITE_URL || `http://localhost:${port}`).replace(/\/$/, ''), later: () => {} }

const email = process.env.ADMIN_EMAIL ?? 'admin@example.com', pass = process.env.ADMIN_PASSWORD ?? token().slice(0, 14)
if (await ensurePlatform(ctx, email, pass) && !process.env.ADMIN_PASSWORD) {
  writeFileSync(join(data, 'platform-login.txt'), `Email: ${email.toLowerCase()}\nPassword: ${pass}\n\nSign in at /login, change the password, then delete this file.\n`, { mode: 0o600 })
  console.log('Platform login saved in data/platform-login.txt')
}
if (ctx.demo && !await ctx.db.get('SELECT 1 FROM restaurants WHERE demo=1 AND settings::json->>\'waiterOn\' IS NOT NULL')) await seedDemo(ctx)

const api = getRequestListener(createApp(ctx).fetch)
const dist = resolve('dist')
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.glb': 'model/gltf-binary', '.vtt': 'text/vtt; charset=utf-8' }
const origin = (q: IncomingMessage) => `${ctx.secure || (ctx.trustProxy && q.headers['x-forwarded-proto'] === 'https') ? 'https' : 'http'}://${q.headers.host ?? 'localhost'}`
const server = createServer()
const vite = dev ? await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' }) : null
server.on('request', async (req, res) => {
  const path = (req.url ?? '/').split('?')[0]
  if (path.startsWith('/api') || path.startsWith('/uploads')) return void api(req, res)
  if (vite) return vite.middlewares(req, res)
  let f = dist
  try { f = resolve(dist, '.' + decodeURIComponent(path)) } catch { /* a badly encoded address falls through to the app */ }
  if (!f.startsWith(dist + sep) || !existsSync(f) || !statSync(f).isFile()) {
    if (extname(path)) { res.writeHead(404).end(); return }
    f = join(dist, 'index.html')
  }
  if (!existsSync(f)) { res.writeHead(500).end('Run npm run build first.'); return }
  // Players ask for a film piece by piece, and iPhones refuse to play one that cannot be.
  const size = statSync(f).size, part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
  if (extname(f) === '.mp4' && part && +part[1] < size) {
    const start = +part[1], end = Math.max(start, Math.min(size - 1, part[2] ? +part[2] : size - 1))
    res.writeHead(206, { 'Content-Type': MIME['.mp4'], 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 })
    return void createReadStream(f, { start, end }).on('error', () => res.destroy()).pipe(res)
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin', 'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
  if (extname(f) === '.html') { const html = readFileSync(f, 'utf8'); res.end(await siteHead(ctx, path, origin(req), html).catch(() => html)) } else createReadStream(f).pipe(res)
})
setInterval(() => void daily(ctx).catch(e => console.error('The reminders did not go out', e)), 3600e3)
server.listen(port, () => console.log(`Running at http://localhost:${port}`))
