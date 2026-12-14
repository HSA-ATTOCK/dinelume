// Lays the finished app out the way Vercel expects it (Build Output API, version 3). Run after `vite build`.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
import { HOME } from '../shared/config.ts'

const out = '.vercel/output', fn = `${out}/functions/server.func`
rmSync(out, { recursive: true, force: true })
mkdirSync(fn, { recursive: true })
cpSync('dist', `${out}/static`, { recursive: true })
await build({
  configFile: false, publicDir: false, logLevel: 'warn', ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'server/vercel.ts', outDir: fn, emptyOutDir: false, target: 'node22', rollupOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } } },
})
cpSync('dist/index.html', `${fn}/index.html`)
writeFileSync(`${fn}/package.json`, '{"type":"module"}')
// Seoul, next to the Supabase database. If the database moves, change this too: every page asks it several questions.
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 60, regions: ['icn1'] }))
const safe = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin' }
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  // Booking reminders and trial notices, once a day: 10 in the morning in Pakistan.
  crons: [{ path: '/api/daily', schedule: '0 5 * * *' }],
  routes: [
    { src: '/(.*)', headers: safe, continue: true },
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/ar/(.*)[.]glb', headers: { 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'public, max-age=86400' }, continue: true },
    // Restaurant pages go through the server, which puts each restaurant's own name and photo in the page for search engines.
    { src: '/(api|uploads|r)/(.*)', dest: '/server' },
    // So does the front page of a restaurant that has its own web address.
    { src: '/', dest: '/server', missing: [{ type: 'host', value: new URL(HOME).hostname }] },
    { handle: 'filesystem' },
    { src: '/assets/(.*)', status: 404, headers: { 'Cache-Control': 'no-store' } },
    { src: '/[^.]*', dest: '/index.html' },
  ],
}, null, 2))
console.log('Ready for Vercel in', out)
