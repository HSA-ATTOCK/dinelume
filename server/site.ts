import type { Hono } from 'hono'
import { z } from 'zod'
import { EMPTY_SITE, type Site, type SitePage } from '../shared/types.ts'
import { blockedReason, Fail, toRestaurant, type Ctx, type Row } from './core.ts'
import { email, str, upload, type Env } from './input.ts'
import * as S from './service.ts'
import { pub, type Kit } from './app.ts'

const photo = upload.unwrap(), blank = z.literal('')
export const siteSchema = z.object({
  on: z.boolean(), food: z.boolean().default(true), theme: z.enum(['dark', 'light']), headline: str(80), story: str(1500), hero: upload, photos: z.array(photo).max(12), hoursNote: str(120),
  email: blank.or(email),
  whatsapp: str(30).transform(s => s.replace(/\D/g, '')).pipe(z.string().regex(/^(\d{7,15})?$/, 'Enter the WhatsApp number with its country code.')),
  instagram: str(120).transform(s => s.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '')).pipe(z.string().regex(/^[\w.]{0,30}$/, 'Enter your Instagram name, such as my.restaurant.')),
  facebook: str(200).pipe(z.string().regex(/^(https:\/\/([\w-]+\.)?facebook\.com\/[\w.\-/?=&%]+)?$/i, 'Paste the full Facebook link, starting with https://www.facebook.com/.')),
})
export const siteOf = (row: Row): Site => ({ ...EMPTY_SITE, ...(row.site ? JSON.parse(row.site) : {}) })
const visible = (row: Row) => siteOf(row).on && !blockedReason(toRestaurant(row))

export function siteRoutes(app: Hono<Env>, { ctx, userOf }: Kit) {
  app.get('/api/site/:slug', async c => {
    const row = await ctx.db.get('SELECT * FROM restaurants WHERE slug=?', c.req.param('slug')); if (!row) throw new Fail(404, 'We could not find that restaurant.')
    const u = await userOf(c), mine = !!u && u.rid === row.id && (u.role === 'owner' || u.role === 'manager'), live = visible(row)
    if (!live && !mine) throw new Fail(404, 'This website is not open yet.')
    const m = await S.menuOf(ctx, row.id), page: SitePage = {
      restaurant: pub(ctx, toRestaurant(row)), site: siteOf(row), plan: S.planOf(row), preview: !live, happy: toRestaurant(row).settings.happy.on ? toRestaurant(row).settings.happy : null, categories: m.categories,
      dishes: m.dishes.map(({ id, categoryId, name, description, price, sizes, spice, veg, allergens, art, photo, popular, tr }) => ({ id, categoryId, name, description, price, sizes, spice, veg, allergens, art, photo, popular, tr })),
    }
    return c.json(page)
  })
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** Gives search engines and chat apps the restaurant's own name, text and photo when its address is shared. */
export async function siteHead(ctx: Ctx, path: string, origin: string, html: string): Promise<string> {
  const there = new URL(origin).hostname.replace(/^www\./, '')
  // A restaurant's own web address opens its website at once. The page says which restaurant it is, so the app knows.
  const own = there !== new URL(ctx.site).hostname ? await ctx.db.get('SELECT slug,domain,domain_seen FROM restaurants WHERE domain IN(?,?)', there, 'www.' + there) : undefined
  if (own) {
    if (!own.domain_seen) await ctx.db.run('UPDATE restaurants SET domain_seen=? WHERE domain=?', Date.now(), own.domain)
    html = html.replace('</head>', () => `<meta name="restaurant" content="${esc(own.slug)}" /></head>`)
  }
  const slug = /^\/r\/([\w-]+)\/?$/.exec(path)?.[1] ?? (path === '/' ? own?.slug : undefined), row = slug && await ctx.db.get('SELECT * FROM restaurants WHERE slug=?', slug)
  if (!row || !visible(row)) return html
  const s = siteOf(row), text = esc((s.story || row.tagline || `Menu and table booking for ${row.name}`).replace(/\s+/g, ' ').slice(0, 200)), name = esc(row.name), img = s.hero ?? row.logo
  return html.replace(/<title>.*?<\/title>/, () => `<title>${name}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${text}" /><meta property="og:type" content="restaurant" /><meta property="og:title" content="${name}" /><meta property="og:description" content="${text}" /><meta property="og:url" content="${esc(origin + (path === '/' ? '/' : '/r/' + slug))}" />${img ? `<meta property="og:image" content="${esc(origin + img)}" />` : ''}`)
}
