// Makes the 3D files in public/ar from the food scenes: node scripts/ar.mjs [dish ...]
// Needs Chrome and playwright-core. Run it again after changing src/food, and commit the files.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { DISHES } from '../src/food/dishes.js'

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright-core')
const ids = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(DISHES)
const page = { name: 'ar-page', configureServer: s => { s.middlewares.use('/ar-bake', (q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<script type="module" src="/scripts/ar/bake.js"></script>') }) } }
const vite = await createServer({ configFile: false, appType: 'custom', plugins: [page], server: { port: 8797 }, optimizeDeps: { include: ['three', 'meshoptimizer'] }, cacheDir: 'node_modules/.vite-ar' }); await vite.listen()
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=default', '--enable-gpu'] }), p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)))
await p.goto('http://localhost:8797/ar-bake'); await p.waitForFunction(() => window.ready, null, { timeout: 60000 })
mkdirSync('public/ar', { recursive: true })
for (const id of ids) { const r = await p.evaluate(id => window.bake(id), id), f = Buffer.from(r.glb, 'base64'); writeFileSync(`public/ar/${id}.glb`, f); console.log(id, r.tris, 'triangles', r.dots, 'dots per unit', Math.round(f.length / 1024), 'KB') }
await b.close(); await vite.close()
