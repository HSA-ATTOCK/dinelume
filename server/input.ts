import type { Context } from 'hono'
import { z } from 'zod'
import { PROP_DEFAULTS, type PropKind } from '../shared/floor.ts'
import { LANG_CODES, type Lang, type Restaurant } from '../shared/types.ts'
import { DEFAULT_SETTINGS, Fail, type Row } from './core.ts'

export type Env = { Variables: { user: Row; rid: string; row: Row; r: Restaurant; diner: Row; visit: Row } }
export type C = Context<Env, any>

export const str = (max: number, min = 0) => z.string().trim().min(min).max(max)
export const email = z.email('Enter a valid email address.').max(120).transform(s => s.toLowerCase())
/** For guests, who can always leave this empty. */
export const maybeEmail = z.literal('').or(email).default('')
export const password = z.string().min(8, 'Use at least 8 characters for the password.').max(200)
export const phone = z.string().transform(s => s.replace(/[^\d+]/g, '')).pipe(z.string().min(7, 'Enter a valid phone number.').max(16, 'Enter a valid phone number.'))
export const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a valid time.')
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date.')
/** Month and day. Nobody needs to know how old a guest is. */
export const birthday = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Choose a valid birthday.').refine(s => new Date(`2024-${s}T12:00Z`).toISOString().slice(5, 10) === s, 'Choose a valid birthday.')
export const method = z.enum(['cash', 'card', 'bank', 'wallet', 'gift'])
export const currency = z.string().refine(c => Intl.supportedValuesOf('currency').includes(c), 'Unknown currency.')
export const tz = z.string().refine(t => { try { new Intl.DateTimeFormat('en', { timeZone: t }); return true } catch { return false } }, 'Unknown time zone.')
export const upload = z.string().regex(/^\/uploads\/[\w-]+\.(jpg|png|webp)$/).nullable()
export const num = (lo: number, hi: number) => z.number().min(lo).max(hi)
export const int = (lo: number, hi: number) => z.number().int().min(lo).max(hi)
export const qty = int(1, 50)
export const key = str(24, 1)
export const lang = z.enum(LANG_CODES as [Lang, ...Lang[]])

export async function body<T extends z.ZodType>(c: C, s: T): Promise<z.infer<T>> {
  const j = await c.req.json().catch(() => { throw new Fail(400, 'That request could not be read.') })
  const r = s.safeParse(j)
  if (r.success) return r.data
  const i = r.error.issues[0]
  throw new Fail(400, i.message.endsWith('.') ? i.message : `Check ${i.path.join(' ') || 'the form'}: ${i.message}.`)
}

const box = { id: key, x: num(-2, 62), y: num(-2, 62), rot: num(-360, 360) }
export const planSchema = z.object({
  width: num(3, 60), depth: num(3, 60), finish: z.enum(['wood', 'tile', 'marble', 'concrete', 'carpet']), wall: hex,
  tables: z.array(z.object({ ...box, label: str(6, 1), shape: z.enum(['round', 'square', 'rect', 'booth']), seats: int(1, 30), w: num(0.4, 12), d: num(0.4, 12) })).max(300),
  props: z.array(z.object({ ...box, kind: z.enum(Object.keys(PROP_DEFAULTS) as [PropKind, ...PropKind[]]), w: num(0.05, 60), d: num(0.05, 60), label: str(24).optional() })).max(300),
}).refine(p => new Set(p.tables.map(t => t.label.toLowerCase())).size === p.tables.length, 'Two tables have the same number. Give each table its own.')
  .refine(p => new Set([...p.tables, ...p.props].map(t => t.id)).size === p.tables.length + p.props.length, 'Two items share an id.')

const price = int(0, 1e9)
export const dishSchema = z.object({
  id: key.optional(), categoryId: key, name: str(60, 1), description: str(200), price, station: key, spice: int(0, 3),
  allergens: z.array(str(20, 1)).max(14), veg: z.boolean(), sizes: z.array(z.object({ name: str(20, 1), price })).max(6),
  art: z.object({ kind: str(16, 1), hue: num(0, 360) }), photo: upload, prepMin: int(1, 180), dealDishId: key.nullable(), dealPrice: price.nullable(), popular: z.boolean(),
})
/** Only Google's own addresses, so a guest is never sent anywhere else. */
const googleLink = (s: string) => URL.canParse(s) && new URL(s).protocol === 'https:' && /(^|\.)(google(\.[a-z]{2,3}){1,2}|g\.page|goo\.gl)$/.test(new URL(s).hostname)
export const settingsSchema = z.object({
  name: str(60, 2), tagline: str(80), color: hex, currency, logo: upload,
  settings: z.object({
    taxPct: num(0, 50), servicePct: num(0, 50), open: time, close: time, tz, wifiName: str(60), wifiPass: str(60), autoAccept: z.boolean(),
    stations: z.array(key).min(1).max(6), rewardThreshold: int(10, 100000), rewardDishId: key.nullable(), bookingMinutes: int(30, 360), address: str(160), phone: str(30),
    closedDays: z.array(int(0, 6)).max(6, 'Leave at least one day open.').default([]), closedDates: z.array(date).max(60).default([]), queueOn: z.boolean().default(true),
    takeawayOn: z.boolean().default(false), takeawayLead: int(5, 240).default(20), langs: z.array(lang).max(LANG_CODES.length).default(LANG_CODES), rewardMode: z.enum(['points', 'visits']).default('points'), rewardVisits: int(2, 50).default(9), alerts: z.boolean().default(true), alertEmail: maybeEmail, summary: z.boolean().default(true),
    deliveryOn: z.boolean().default(false), deliveryDrive: int(5, 120).default(20), tips: z.enum(['taker', 'shared']).default('shared'), birthdayOn: z.boolean().default(false), birthdayPct: int(1, 100).default(20),
    areas: z.array(z.object({ name: str(40, 1), fee: price, min: price })).max(30).default([]),
    google: str(300).refine(s => !s || googleLink(s), 'Paste the review link from Google, starting with https://.').default(''),
    winbackOn: z.boolean().default(false), winbackDays: int(14, 365).default(45), winbackPct: int(0, 100).default(15), waiterOn: z.boolean().default(true),
    happy: z.object({ on: z.boolean(), name: str(30, 1), from: time, to: time, days: z.array(int(0, 6)).max(7), pct: int(1, 90), categories: z.array(key).max(40) }).refine(h => h.from < h.to, 'Happy hour must end after it starts.').refine(h => !h.on || h.days.length, 'Choose at least one day for happy hour.').default(DEFAULT_SETTINGS.happy),
  }).refine(s => !s.deliveryOn || s.areas.length, 'Add at least one delivery area, or turn delivery off.').refine(s => new Set(s.areas.map(a => a.name.toLowerCase())).size === s.areas.length, 'Two delivery areas have the same name.').refine(s => s.open < s.close, 'Closing time must be after opening time.'),
})
