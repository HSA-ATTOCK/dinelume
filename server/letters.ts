import { BRAND, TRIAL_DAYS } from '../shared/config.ts'
import { money } from '../shared/money.ts'
import { dayIn, timeIn } from '../shared/time.ts'
import type { Order, Restaurant, Role, Visit } from '../shared/types.ts'
import { sha, token, type Ctx, type Row } from './core.ts'
import type { Draft } from './mail.ts'
import { siteOf } from './site.ts'
import type { DayNumbers } from './summary.ts'

// ---- how every email looks
interface Body {
  title: string
  say: string[]
  /** The one thing people open the email for, such as the time of a booking. */
  big?: { top: string; main: string; under: string }
  facts?: [string, string][]
  /** Dishes with prices, then the totals. */
  lines?: [string, string][]; sums?: [string, string][]
  button?: [label: string, url: string]
  after?: string[]
  foot: string
}
interface Look { name: string; color: string; logo: string | null }
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** Black or white, whichever is easier to read on this colour. */
const ink = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#1d0f1c' : '#ffffff'
}
const FONT = "font-family:Onest,'Segoe UI',Helvetica,Arial,sans-serif"
/** Mail apps only understand tables and styles written on each element. */
function draw(look: Look, b: Body): { html: string; text: string } {
  const on = ink(look.color), row = (inner: string, pad = '0 32px 20px') => `<tr><td style="padding:${pad};${FONT};font-size:16px;line-height:1.55;color:#33232f">${inner}</td></tr>`
  const p = (s: string) => `<p style="margin:0 0 12px">${esc(s)}</p>`
  const pairs = (l: [string, string][], strong = false) => l.map(([a, v], i) => `<tr><td style="padding:7px 16px 7px 0;${FONT};font-size:15px;line-height:1.4;color:#6f5d6a;vertical-align:top">${esc(a)}</td><td align="right" style="padding:7px 0;${FONT};font-size:15px;line-height:1.4;color:#1d0f1c;${strong && i === l.length - 1 ? 'font-weight:700;font-size:18px;' : ''}">${esc(v)}</td></tr>`).join('')
  const table = (x: string, line = false) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${line ? 'border-top:1px solid #e6dbe2;' : ''}">${x}</table>`
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(b.title)}</title></head>
<body style="margin:0;padding:0;background:#efe6eb"><div style="display:none;max-height:0;overflow:hidden">${esc(b.big ? `${b.big.main}, ${b.big.under}` : b.say[0] ?? '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe6eb"><tr><td align="center" style="padding:24px 12px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:${look.color};padding:20px 32px;${FONT};font-size:18px;font-weight:700;color:${on}">${look.logo ? `<img src="${esc(look.logo)}" alt="" height="36" style="height:36px;width:auto;vertical-align:middle;margin-right:12px;border-radius:8px">` : ''}${esc(look.name)}</td></tr>
${row(`<h1 style="margin:0;${FONT};font-size:26px;line-height:1.25;font-weight:700;color:#1d0f1c">${esc(b.title)}</h1>`, '32px 32px 14px')}
${b.say.length ? row(b.say.map(p).join(''), '0 32px 10px') : ''}
${b.big ? row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f2f5;border-radius:14px"><tr><td align="center" style="padding:20px;${FONT};color:#33232f;font-size:16px;line-height:1.4">${esc(b.big.top)}<div style="font-size:44px;line-height:1.2;font-weight:700;color:#1d0f1c">${esc(b.big.main)}</div>${esc(b.big.under)}</td></tr></table>`) : ''}
${b.facts?.length ? row(table(pairs(b.facts))) : ''}
${b.lines?.length ? row(table(pairs(b.lines)) + (b.sums?.length ? table(pairs(b.sums, true), true) : '')) : ''}
${b.button ? row(`<a href="${esc(b.button[1])}" style="display:inline-block;background:${look.color};color:${on};${FONT};font-size:16px;font-weight:700;text-decoration:none;padding:14px 26px;border-radius:12px">${esc(b.button[0])}</a>`, '4px 32px 24px') : ''}
${b.after?.length ? row(b.after.map(p).join(''), '0 32px 12px') : ''}
<tr><td style="padding:18px 32px 24px;border-top:1px solid #e6dbe2;${FONT};font-size:13px;line-height:1.5;color:#6f5d6a">${esc(b.foot)}</td></tr>
</table></td></tr></table></body></html>`
  const text = [b.title, ...b.say, b.big && `${b.big.top}\n${b.big.main}\n${b.big.under}`, [...b.facts ?? [], ...b.lines ?? [], ...b.sums ?? []].map(([a, v]) => `${a}: ${v}`).join('\n'), b.button && `${b.button[0]}: ${b.button[1]}`, ...b.after ?? [], b.foot].filter(Boolean).join('\n\n')
  return { html, text }
}

// ---- pieces
const DAY = 86400e3
const us: Look = { name: BRAND, color: '#ff5a2b', logo: null }
const REPLY = 'Questions? Just reply to this email.'
const longDay = (ms: number, tz: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(ms)
const n = (x: number, one: string) => `${x} ${x === 1 ? one : one + 's'}`
/** Strangers can have us email someone else. A name that looks like a link is left out, so nobody can advertise that way. */
const named = (s: string, other = '') => (/[/:@\\]|\w\.\w{2}/.test(s) ? other : s.trim())
const hi = (name: string) => { const x = named(name); return x ? `Hello ${x},` : 'Hello,' }
const lookOf = (ctx: Ctx, r: Restaurant): Look => ({ name: r.name, color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : us.color, logo: r.logo && !r.logo.endsWith('.webp') ? ctx.site + r.logo : null })
const guestFoot = (r: Restaurant) => [`Sent by ${r.name}${r.settings.address ? `, ${r.settings.address}` : ''}.`, r.settings.phone && `To reach them, call ${r.settings.phone}.`].filter(Boolean).join(' ')

/** From us to somebody who uses the software. */
const ours = (to: string, subject: string, b: Omit<Body, 'foot'> & { foot?: string }, x: Partial<Draft> = {}): Draft => ({ to, subject, ...draw(us, { foot: REPLY, ...b }), ...x })
/** From a restaurant to its own guest. The demo restaurant never writes to anybody. */
function toGuest(ctx: Ctx, row: Row, r: Restaurant, to: string | null, subject: string, b: Omit<Body, 'foot'> & { foot?: string }, x: Partial<Draft> = {}): Draft | null {
  return !to || r.demo ? null : { to, subject, from: r.name, reply: siteOf(row).email || r.settings.alertEmail || null, rid: r.id, guest: true, ...draw(lookOf(ctx, r), { ...b, foot: [guestFoot(r), b.foot].filter(Boolean).join(' ') }), ...x }
}
/** From us to a restaurant, about something a guest did. */
async function alert(ctx: Ctx, r: Restaurant, subject: string, b: Omit<Body, 'foot'>, x: Partial<Draft> = {}): Promise<Draft | null> {
  if (r.demo || !r.settings.alerts) return null
  const to = r.settings.alertEmail || (await ownerOf(ctx, r.id))?.email
  return to ? { to, subject, rid: r.id, ...draw(lookOf(ctx, r), { ...b, foot: 'You can turn these alerts off, or send them to another address, under Settings.' }), ...x } : null
}
/** An owner can have more restaurants than the one they signed up with. */
const ownerOf = (ctx: Ctx, rid: string) => ctx.db.get("SELECT * FROM users WHERE role='owner' AND (rid=? OR id IN(SELECT uid FROM owners WHERE rid=?)) ORDER BY seq LIMIT 1", rid, rid)
const admins = (ctx: Ctx) => ctx.db.all("SELECT email FROM users WHERE role='platform'")

/** A link that lets somebody choose a password, once. Only its fingerprint is stored. The part after # never reaches a server log. */
export async function passwordLink(ctx: Ctx, uid: string, ms: number) {
  const t = token()
  await ctx.db.run('INSERT INTO resets(hash,uid,expires) VALUES(?,?,?)', sha(t), uid, Date.now() + ms)
  return `${ctx.site}/reset#${t}`
}

// ---- accounts
export async function signedUp(ctx: Ctx, rid: string): Promise<(Draft | null)[]> {
  const r = (await ctx.db.get('SELECT * FROM restaurants WHERE id=?', rid))!, o = (await ownerOf(ctx, rid))!, phone = JSON.parse(r.settings).phone as string
  return [
    ours(o.email, `We have received your ${BRAND} signup`, { title: 'We have received your signup', say: [hi(o.name), `Thank you for signing up ${named(r.name, 'your restaurant')}. We check every new restaurant before it opens, and we may call you.`, `We will email you as soon as it is approved. Your ${TRIAL_DAYS} free days start then, not now.`], after: [`If you did not sign up, you can ignore this email.`] }, { rid, guest: true }),
    ...(await admins(ctx)).map(a => ours(a.email, `New signup: ${r.name}`, { title: `${r.name} wants to join`, say: ['They stay closed until you approve them.'], facts: [['Owner', o.name], ['Phone', phone || 'Not given'], ['Email', o.email], ['Currency', r.currency]], button: ['Approve or decline', ctx.site + '/admin'], foot: `Sent by your own ${BRAND} admin.` }, { rid, reply: o.email })),
  ]
}
const about = async (ctx: Ctx, rid: string, f: (r: Row, o: Row) => Draft | Promise<Draft>): Promise<Draft | null> => {
  const r = await ctx.db.get('SELECT * FROM restaurants WHERE id=? AND demo=0', rid), o = r && await ownerOf(ctx, rid)
  return r && o ? { ...await f(r, o), rid } : null
}
const until = (r: Row) => longDay(r.trial_ends, JSON.parse(r.settings).tz)
export const approved = (ctx: Ctx, rid: string) => about(ctx, rid, (r, o) => ours(o.email, `${r.name} is approved`, {
  title: `${r.name} is approved`, say: [hi(o.name), `Welcome to ${BRAND}. Your free trial runs until ${until(r)}.`, 'Three things to do first: add your dishes, draw your hall, then print the table codes.'], button: ['Open your restaurant', ctx.site + '/app'],
}))
export const declined = (ctx: Ctx, rid: string) => about(ctx, rid, (r, o) => ours(o.email, `About your ${BRAND} signup`, {
  title: 'We could not approve your signup', say: [hi(o.name), `We have looked at ${r.name} and cannot open it on ${BRAND} right now.`, 'If you think this is a mistake, reply to this email and tell us a little more about your restaurant.'],
}))
export const added = (ctx: Ctx, rid: string) => about(ctx, rid, async (r, o) => ours(o.email, `${r.name} is ready on ${BRAND}`, {
  title: `${r.name} is ready`, say: [hi(o.name), `We have set up your restaurant on ${BRAND}. Your free trial runs until ${until(r)}.`], facts: [['You sign in with', o.email]], button: ['Choose your password', await passwordLink(ctx, o.id, 7 * DAY)], after: ['The button works once, for 7 days.'],
}, { until: Date.now() + DAY }))
export const statusChanged = (ctx: Ctx, rid: string, was: { status: string; trial_ends: number }) => about(ctx, rid, (r, o) => {
  const open = { button: ['Open your restaurant', ctx.site + '/app'] as [string, string] }
  if (r.status === 'paused') return ours(o.email, `${r.name} is paused`, { title: `${r.name} is paused`, say: [hi(o.name), 'Guests cannot order or book right now. Your menu, hall and past orders are all kept.', 'Reply to this email to carry on.'] })
  if (r.status === 'active') return ours(o.email, `${r.name} is active`, { title: 'Your account is active', say: [hi(o.name), `Thank you. ${r.name} is fully open, with every feature.`], ...open })
  return ours(o.email, `Your free trial runs until ${until(r)}`, { title: was.status === 'trial' ? 'Your trial is longer' : 'Your trial is open', say: [hi(o.name), `${r.name} is free to use until ${until(r)}.`], ...open })
})
export const trialEnding = (ctx: Ctx, rid: string) => about(ctx, rid, (r, o) => ours(o.email, `Your free trial ends on ${until(r)}`, {
  title: `Your trial ends on ${until(r)}`, say: [hi(o.name), `After that, guests of ${r.name} cannot order or book until we agree a price together.`, 'Reply to this email and we will call you. Everything you have set up is kept.'],
}, { key: `ending:${rid}:${r.trial_ends}` }))
export const trialOver = (ctx: Ctx, rid: string) => about(ctx, rid, (r, o) => ours(o.email, 'Your free trial has ended', {
  title: 'Your free trial has ended', say: [hi(o.name), `Guests cannot order or book at ${r.name} right now. Your menu, hall and past orders are all kept.`, 'Reply to this email to carry on.'],
}, { key: `over:${rid}:${r.trial_ends}` }))
export async function trialNews(ctx: Ctx, list: Row[]): Promise<Draft[]> {
  return (await admins(ctx)).flatMap(a => list.map(r => ours(a.email, `Trial ending: ${r.name}`, { title: `${r.name} is on its last days`, say: [`The free trial ends on ${until(r)}. This is a good moment to call and agree a price.`], facts: [['Owner', r.owner_name], ['Phone', JSON.parse(r.settings).phone || 'Not given'], ['Email', r.owner]], button: ['Open your admin', ctx.site + '/admin'], foot: `Sent by your own ${BRAND} admin.` }, { rid: r.id, reply: r.owner, key: `ending:${r.id}:${r.trial_ends}:${a.email}` })))
}

const JOB: Record<Role, string> = { owner: 'the owner', manager: 'a manager', waiter: 'a waiter', kitchen: 'the kitchen', driver: 'a driver', platform: 'the admin' }
export async function joinedTeam(ctx: Ctx, r: Restaurant, uid: string): Promise<Draft> {
  const u = (await ctx.db.get('SELECT * FROM users WHERE id=?', uid))!
  return ours(u.email, `Your login for ${r.name}`, { title: `You can sign in to ${r.name}`, say: [hi(u.name), `${r.name} uses ${BRAND} to run its tables and orders. You have a login as ${JOB[u.role as Role]}.`], facts: [['You sign in with', u.email]], button: ['Choose your password', await passwordLink(ctx, u.id, 7 * DAY)], after: ['The button works once, for 7 days. You can also use the password your manager gave you.'], foot: 'If you do not work there, you can ignore this email.' }, { rid: r.id, guest: true })
}
export async function forgot(ctx: Ctx, u: Row): Promise<Draft> {
  return ours(u.email, `Choose a new ${BRAND} password`, { title: 'Choose a new password', say: [hi(u.name), 'Somebody asked to reset the password for this email address. If that was you, press the button.'], button: ['Choose a new password', await passwordLink(ctx, u.id, 3600e3)], after: ['The button works once, for one hour.', 'If it was not you, ignore this email. Your password stays the same.'] }, { rid: u.rid, until: Date.now() + 3600e3 })
}
export const passwordChanged = (ctx: Ctx, u: Row): Draft => ours(u.email, `Your ${BRAND} password was changed`, { title: 'Your password was changed', say: [hi(u.name), 'Every other device has been signed out.', 'If this was not you, choose a new password straight away.'], button: ['Choose a new password', ctx.site + '/forgot'] }, { rid: u.rid })

export async function asked(ctx: Ctx, b: { restaurant: string; name: string; contact: string; tables: number | null; message: string }): Promise<Draft[]> {
  const mail = b.contact.includes('@') ? b.contact.toLowerCase() : null
  return [
    ...(await admins(ctx)).map(a => ours(a.email, `${b.restaurant} wants to talk`, { title: `${b.restaurant} wants to talk`, say: b.message ? [b.message] : ['They asked you to get in touch.'], facts: [['Name', b.name], ['Contact', b.contact], ['Tables', b.tables ? String(b.tables) : 'Not given']], button: ['Open your admin', ctx.site + '/admin'], foot: mail ? 'Reply to this email to answer them directly.' : `Sent by your own ${BRAND} admin.` }, { reply: mail })),
    ...mail ? [ours(mail, 'We have your message', { title: 'Thank you for writing to us', say: ['Hello,', 'We have your message and will get back to you soon to talk about what your restaurant needs.'], button: [`See how ${BRAND} works`, ctx.site], after: ['If you did not write to us, you can ignore this email.'] }, { guest: true })] : [],
  ]
}

// ---- bookings. `b` is a row of the bookings table.
const tableOf = async (ctx: Ctx, b: Row) => (await ctx.db.get('SELECT label FROM tables WHERE rid=? AND id=?', b.rid, b.tid))?.label ?? ''
const slotOf = (r: Restaurant, b: Row, table: string) => ({ top: longDay(b.starts, r.settings.tz), main: timeIn(b.starts, r.settings.tz), under: `Table ${table} for ${n(b.party, 'guest')}` })
const shortDay = (b: Row, r: Restaurant) => `${longDay(b.starts, r.settings.tz)} at ${timeIn(b.starts, r.settings.tz)}`
export async function booked(ctx: Ctx, row: Row, r: Restaurant, b: Row, byGuest: boolean): Promise<(Draft | null)[]> {
  const big = slotOf(r, b, await tableOf(ctx, b))
  return [
    toGuest(ctx, row, r, b.email, `Your table at ${r.name}, ${shortDay(b, r)}`, { title: 'Your table is booked', say: [hi(b.name), `We look forward to seeing you at ${r.name}.`], big, button: ['See or cancel your booking', `${ctx.site}/booking/${b.code}`], after: ['If your plans change, please cancel so somebody else can have the table.'] }, { key: 'booked:' + b.id, until: b.starts }),
    byGuest ? await alert(ctx, r, `New booking: ${shortDay(b, r)}`, { title: 'New booking', say: [], big, facts: [['Name', b.name], ['Phone', b.phone], ...b.email ? [['Email', b.email] as [string, string]] : [], ...b.note ? [['Note', b.note] as [string, string]] : []], button: ['Open bookings', ctx.site + '/app/bookings'] }, { until: b.starts }) : null,
  ]
}
export async function bookingCancelled(ctx: Ctx, row: Row, r: Restaurant, b: Row, byGuest: boolean): Promise<(Draft | null)[]> {
  const big = slotOf(r, b, await tableOf(ctx, b))
  return [
    toGuest(ctx, row, r, b.email, `Your booking at ${r.name} is cancelled`, { title: byGuest ? 'Your booking is cancelled' : `${r.name} had to cancel your booking`, say: [hi(b.name), byGuest ? 'We have cancelled this booking for you:' : 'We are sorry. The restaurant cancelled this booking:'], big, button: ['Book another table', `${ctx.site}/book/${r.slug}`] }),
    byGuest ? await alert(ctx, r, `Cancelled: ${shortDay(b, r)}`, { title: 'A guest cancelled', say: ['The table is free again.'], big, facts: [['Name', b.name], ['Phone', b.phone]], button: ['Open bookings', ctx.site + '/app/bookings'] }, { until: b.starts }) : null,
  ]
}
export async function bookingSoon(ctx: Ctx, row: Row, r: Restaurant, b: Row): Promise<Draft | null> {
  const day = dayIn(b.starts, r.settings.tz) === dayIn(Date.now(), r.settings.tz) ? 'today' : 'tomorrow'
  return toGuest(ctx, row, r, b.email, `See you ${day} at ${r.name}`, { title: `See you ${day}`, say: [hi(b.name), `This is a reminder of your table at ${r.name}.`], big: slotOf(r, b, await tableOf(ctx, b)), button: ['See or cancel your booking', `${ctx.site}/booking/${b.code}`], after: ['If you cannot come, please cancel so somebody else can have the table.'] }, { key: 'soon:' + b.id, until: b.starts })
}

// ---- the queue at the door
export const tableReady = (ctx: Ctx, row: Row, r: Restaurant, q: Row) => toGuest(ctx, row, r, q.email, `Your table at ${r.name} is ready`, { title: 'Your table is ready', say: [hi(q.name), `Please come to the front of ${r.name} now.`], facts: [['Guests', String(q.party)]], button: ['See your place', `${ctx.site}/wait/${q.code}`] }, { until: Date.now() + 10 * 60e3 })

// ---- takeaway and receipts
const dishes = (r: Restaurant, orders: Order[]): [string, string][] => orders.flatMap(o => o.items).filter(i => i.status !== 'cancelled').map(i => [`${i.qty} × ${i.name}${i.size ? `, ${i.size}` : ''}`, i.price ? money(i.price * i.qty, r.currency) : 'Free'])
function sums(r: Restaurant, v: Visit): [string, string][] {
  const b = v.bill, $ = (x: number) => money(x, r.currency), all: [string, number][] = [['Discount', -b.discount], ['Service', b.service], ['Tax', b.tax], ['Delivery', b.fee]], extra = all.filter(([, x]) => x).map(([k, x]) => [k, $(x)] as [string, string])
  return [...extra.length ? [['Subtotal', $(b.subtotal)] as [string, string], ...extra] : [], ['Total', $(b.total)]]
}
const payHow = (t: Row) => t.delivery ? 'You pay the driver at your door.' : 'You pay at the restaurant when you collect.'
const where = (t: Row): [string, string][] => t.delivery ? [['Deliver to', `${t.address}, ${t.area}`]] : []
/** What a takeaway will cost. Before staff accept it, nothing is on the bill yet. */
function expected(r: Restaurant, v: Visit): [string, string][] {
  if (v.orders[0].status !== 'placed') return sums(r, v)
  const sum = v.orders[0].items.reduce((x, i) => x + i.price * i.qty, 0), tax = Math.round(sum * r.settings.taxPct / 100), fee = v.takeaway?.delivery?.fee ?? 0
  return [...tax ? [['Tax', money(tax, r.currency)] as [string, string]] : [], ...fee ? [['Delivery', money(fee, r.currency)] as [string, string]] : [], ['Total', money(sum + tax + fee, r.currency)]]
}
const pickup = (r: Restaurant, t: Row) => ({ top: t.delivery ? 'Arrives around' : 'Collect', main: timeIn(t.pickup, r.settings.tz), under: longDay(t.pickup, r.settings.tz) })
const follow = (ctx: Ctx, t: Row): [string, string] => ['Follow your order', `${ctx.site}/pickup/${t.code}`]
/** `t` is a row of the takeaway table and `v` its visit. */
export async function takeawaySent(ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit): Promise<(Draft | null)[]> {
  const o = v.orders[0], lines = dishes(r, v.orders), notes = o.items.filter(i => i.note).map(i => [`Note for ${i.name}`, i.note] as [string, string])
  return [
    toGuest(ctx, row, r, t.email, `We sent your order to ${r.name}`, { title: 'We sent your order', say: [hi(t.name), `${r.name} will confirm it in a moment. We will email you then.`], facts: [['Order number', String(o.number)], ...where(t)], lines, sums: expected(r, v), button: follow(ctx, t), after: [payHow(t)] }),
    await alert(ctx, r, `New ${t.delivery ? 'delivery' : 'takeaway'} order ${o.number}`, { title: `New ${t.delivery ? 'delivery' : 'takeaway'} order ${o.number}`, say: ['The guest is waiting for you to accept it.'], big: t.asap ? { ...pickup(r, t), top: 'As soon as possible' } : pickup(r, t), facts: [['Name', t.name], ['Phone', t.phone], ...where(t), ...notes], lines, sums: expected(r, v), button: ['Accept or decline', ctx.site + '/app/takeaway'] }, { until: Date.now() + 2 * 3600e3 }),
  ]
}
export function takeawayAnswered(ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit, yes: boolean): Draft | null {
  const o = v.orders[0], at = { ...t, pickup: t.asap && o.dueAt ? o.dueAt + (t.delivery ? r.settings.deliveryDrive * 60e3 : 0) : t.pickup }
  return yes
    ? toGuest(ctx, row, r, t.email, `${r.name} confirmed your order ${o.number}`, { title: 'Your order is confirmed', say: [hi(t.name), t.delivery ? `${r.name} is cooking order ${o.number} and will bring it to you.` : `Show order number ${o.number} at the counter.`], big: pickup(r, at), facts: where(t), lines: dishes(r, v.orders), sums: sums(r, v), button: follow(ctx, t), after: [payHow(t)] }, { key: 'yes:' + v.id })
    : toGuest(ctx, row, r, t.email, `${r.name} could not take your order`, { title: 'The restaurant could not take this order', say: [hi(t.name), `We are sorry. Order ${o.number} was declined, and you have not paid anything.`], button: ['Order again', `${ctx.site}/order/${r.slug}`] })
}
export const takeawayReady = (ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit) => t.delivery ? null : toGuest(ctx, row, r, t.email, `Your order at ${r.name} is ready`, { title: 'Your order is ready', say: [hi(t.name), `It is packed and waiting at ${r.name}.`], big: { top: 'Show this number', main: String(v.orders[0].number), under: 'at the counter' }, button: follow(ctx, t) }, { key: 'ready:' + v.id, until: Date.now() + 2 * 3600e3 })
export const onTheWay = (ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit) => toGuest(ctx, row, r, t.email, `Your order from ${r.name} is on its way`, { title: 'Your order is on its way', say: [hi(t.name), `Order ${v.orders[0].number} has left ${r.name}.`], facts: where(t), button: follow(ctx, t), after: v.bill.remaining ? [`Please have ${money(v.bill.remaining, r.currency)} ready for the driver.`] : [] }, { key: 'gone:' + v.id, until: Date.now() + 2 * 3600e3 })
export const takeawayCancelled = (ctx: Ctx, r: Restaurant, t: Row, v: Visit) => alert(ctx, r, `Cancelled: takeaway order ${v.orders[0].number}`, { title: `Order ${v.orders[0].number} was cancelled`, say: [`${t.name} cancelled before you accepted it. You do not need to do anything.`] })
export function receipt(ctx: Ctx, row: Row, r: Restaurant, v: Visit, to: string | null, table: string, x: Partial<Draft> = {}): Draft | null {
  const b = v.bill, tz = r.settings.tz, $ = (a: number) => money(a, r.currency), left = b.total - b.paid
  return toGuest(ctx, row, r, to, `Your receipt from ${r.name}`, {
    title: left > 0 ? 'Your bill so far' : 'Thank you for coming', say: [left > 0 ? `${$(left)} is still to pay.` : `Here is your receipt from ${r.name}.`], facts: [['Date', `${longDay(v.openedAt, tz)}, ${timeIn(v.openedAt, tz)}`], [table ? 'Table' : v.takeaway?.delivery ? 'Delivery' : 'Takeaway', table || `Order ${v.orders[0]?.number}`]], lines: dishes(r, v.orders.filter(o => o.status === 'accepted')), sums: sums(r, v),
    button: r.settings.google && left <= 0 ? ['Review us on Google', r.settings.google] : undefined,
    after: b.paid ? [`Paid: ${$(b.paid)}${b.tips ? `, plus a tip of ${$(b.tips)}` : ''}.`] : [],
  }, x)
}
export const badReview = (ctx: Ctx, r: Restaurant, did: string, b: { stars: number; text: string }, who: string, table: string) => alert(ctx, r, `A guest gave ${n(b.stars, 'star')}`, { title: `A guest gave ${n(b.stars, 'star')}`, say: [b.text || 'They did not write anything.'], facts: [['Guest', who], ['Table', table]], after: ['They may still be in the restaurant. A quick word now can turn the evening around.'] }, { key: 'review:' + did })

// ---- stock, the day's numbers, gift cards and birthdays
const UNIT: Record<string, string> = { kg: 'kg', l: 'litres', piece: 'pieces' }
export const lowStock = (ctx: Ctx, r: Restaurant, list: Row[]) => { const t = list.length === 1 ? `${list[0].name} is running low` : `${list.length} ingredients are running low`; return alert(ctx, r, t, { title: t, say: [], facts: list.map(x => [x.name, `${Math.max(0, x.have) / 1000} ${UNIT[x.unit]} left`]), button: ['Open your stock', ctx.site + '/app/stock'] }) }
const compare = (d: DayNumbers, r: Restaurant) => d.before ? `${money(Math.abs(d.sales - d.before), r.currency)} ${d.sales >= d.before ? 'more' : 'less'} than a week before` : 'in sales'
export async function dayLetter(ctx: Ctx, r: Restaurant, d: DayNumbers, key: string): Promise<Draft | null> {
  const to = r.settings.alertEmail || (await ownerOf(ctx, r.id))?.email, $ = (x: number) => money(x, r.currency), clock = (h: number) => `${String(h).padStart(2, '0')}:00`, day = longDay(Date.parse(d.day + 'T12:00Z'), 'UTC')
  const some = (yes: unknown, k: string, v: () => string): [string, string][] => yes ? [[k, v()]] : []
  return !to || r.demo ? null : { to, subject: `${r.name}, ${day}: ${$(d.sales)}`, rid: r.id, key, ...draw(lookOf(ctx, r), {
    title: 'Your day in numbers', say: [], big: { top: day, main: $(d.sales), under: compare(d, r) },
    facts: [['Guests', String(d.guests)], ['Payments', String(d.bills)], ...some(d.tips, 'Tips', () => $(d.tips)), ...some(d.busiest !== null, 'Busiest hour', () => `${clock(d.busiest!)} to ${clock((d.busiest! + 1) % 24)}`), ...some(d.rating, 'Average rating', () => `${d.rating!.toFixed(1)} of 5`), ...some(d.cards, 'Gift cards sold', () => $(d.cards)), ...some(d.stock.length, 'Running low', () => d.stock.join(', '))],
    lines: d.best.map(x => [x.name, `${x.qty} sold`]), button: ['Open your overview', ctx.site + '/app'],
    after: d.low.map(x => `${n(x.stars, 'star')} from ${x.name}: ${x.text || 'no comment'}`), foot: 'You can turn this email off under Settings.',
  }) }
}
export const giftCard = (ctx: Ctx, row: Row, r: Restaurant, g: Row, to: string) => toGuest(ctx, row, r, to, `A gift card for ${r.name}`, { title: 'You have a gift card', say: [hi(g.name), ...g.message ? [g.message] : [], `Show this code at ${r.name}, or enter it on your phone when you pay.`], big: { top: money(g.amount, r.currency), main: `${g.code.slice(0, 5)}-${g.code.slice(5)}`, under: g.expires ? `Valid until ${longDay(g.expires, r.settings.tz)} ${new Date(g.expires).getUTCFullYear()}` : 'It never expires' }, after: ['You can use it in parts. Keep the code to yourself, because anyone who has it can spend it.'] }, { key: 'gift:' + g.id, until: Date.now() + 7 * DAY })
const gone = (d: number) => d < 60 ? `${d} days` : `${Math.round(d / 30)} months`
export const welcomeLetter = (ctx: Ctx, row: Row, r: Restaurant, m: Row, key: string, until: number) => toGuest(ctx, row, r, m.email, `${r.name} would love to see you again`, {
  title: 'It has been a while', say: [hi(m.name), `You were last at ${r.name} ${gone(Math.floor((Date.now() - m.last) / 86400e3))} ago. Your table is waiting.`],
  ...r.settings.winbackPct ? { big: { top: 'Welcome back', main: `${r.settings.winbackPct}% off`, under: `once, until ${longDay(until, r.settings.tz)}` } } : {},
  button: ['Book a table', `${ctx.site}/book/${r.slug}`], after: [...r.settings.winbackPct ? ['Enter the same phone number at your table, and the waiter takes it off your bill.'] : [], ...m.card ? [`Your loyalty card: ${ctx.site}/c/${m.card}`] : []],
  foot: `You get this because you agreed to offers from ${r.name}. To stop: ${ctx.site}/stop/${m.stop}`,
}, { key })
export const birthdayLetter = (ctx: Ctx, row: Row, r: Restaurant, m: Row, key: string) => toGuest(ctx, row, r, m.email, `Happy birthday from ${r.name}`, { title: 'Happy birthday', say: [hi(m.name), `Come and celebrate with us at ${r.name}.`], big: { top: 'Your birthday offer', main: `${r.settings.birthdayPct}% off`, under: 'once, within three days of your birthday' }, button: ['Book a table', `${ctx.site}/book/${r.slug}`], after: ['Enter the same phone number at your table, and bring something that shows your date of birth.', `To get no more birthday emails: ${ctx.site}/stop/${m.stop}`] }, { key, until: Date.now() + 3 * DAY })

// ---- web addresses and invoices
export const domainAsked = async (ctx: Ctx, r: Row, domain: string) => (await admins(ctx)).map(a => ours(a.email, `${r.name} wants to use ${domain}`, { title: 'A restaurant wants its own web address', say: [`${r.name} wants guests to find them at ${domain}. Add it to this project in Vercel, under Settings, then Domains.`], button: ['Open your admin', ctx.site + '/admin'], foot: `Sent by your own ${BRAND} admin.` }, { rid: r.id }))
interface Pay { how: string; link: string }
const span = (i: Row) => `${longDay(i.starts, 'UTC')} to ${longDay(i.ends - DAY, 'UTC')}`
const bill = (ctx: Ctx, r: Row, i: Row, pay: Pay) => ({ big: { top: `Invoice ${i.number}`, main: money(i.amount, i.currency), under: `Please pay by ${longDay(i.due, 'UTC')}` }, facts: [['Restaurant', r.name], ['Period', span(i)]] as [string, string][], button: (pay.link ? ['Pay now', pay.link] : ['See your invoices', ctx.site + '/app/billing']) as [string, string], after: [...pay.how ? pay.how.split(/\n+/) : ['Reply to this email and we will tell you how to pay.'], `After paying, press "I have paid" under Billing: ${ctx.site}/app/billing`] })
export const invoice = (ctx: Ctx, i: Row, pay: Pay) => about(ctx, i.rid, (r, o) => ours(o.email, `Invoice ${i.number} for ${r.name}`, { title: 'Your monthly invoice', say: [hi(o.name)], ...bill(ctx, r, i, pay) }, { key: 'invoice:' + i.id, until: Date.now() + 3 * DAY }))
export const invoiceSoon = (ctx: Ctx, i: Row, pay: Pay) => about(ctx, i.rid, (r, o) => ours(o.email, `Reminder: invoice ${i.number} is due soon`, { title: 'Your invoice is due soon', say: [hi(o.name), 'If you have paid already, thank you. Please let us know under Billing.'], ...bill(ctx, r, i, pay) }, { key: 'invoice-soon:' + i.id }))
export const invoiceLate = (ctx: Ctx, i: Row, pay: Pay, round: number) => about(ctx, i.rid, (r, o) => { const t = round > 1 ? 'is still open' : 'is late'; return ours(o.email, `Invoice ${i.number} ${t}`, { title: `This invoice ${t}`, say: [hi(o.name), `We have not received your payment for ${r.name} yet.`, ...round > 1 ? ['Please pay it now, or reply to this email so we can find a solution together.'] : []], ...bill(ctx, r, i, pay) }, { key: `invoice-late:${round}:${i.id}` }) })
export const invoicePaid = (ctx: Ctx, i: Row) => about(ctx, i.rid, (r, o) => ours(o.email, `Invoice ${i.number} is paid`, { title: 'Thank you for your payment', say: [hi(o.name), `We received ${money(i.amount, i.currency)} for ${r.name}.`], facts: [['Invoice', String(i.number)], ['Period', span(i)]] }, { key: 'invoice-paid:' + i.id }))
async function forSeller(ctx: Ctx, i: Row, key: string, what: string, say: string): Promise<Draft[]> {
  const r = (await ctx.db.get('SELECT * FROM restaurants WHERE id=?', i.rid))!, o = await ownerOf(ctx, i.rid), t = `${r.name} ${what}`
  return (await admins(ctx)).map(a => ours(a.email, t, { title: t, say: [say], facts: [['Invoice', String(i.number)], ['Amount', money(i.amount, i.currency)], ...i.ref ? [['Their note', i.ref] as [string, string]] : [], ['Owner', o?.name ?? ''], ['Phone', JSON.parse(r.settings).phone || 'Not given']], button: ['Open your admin', ctx.site + '/admin'], foot: `Sent by your own ${BRAND} admin.` }, { rid: r.id, reply: o?.email, key: `${key}:${i.id}:${a.email}` }))
}
export const saidPaid = (ctx: Ctx, i: Row) => forSeller(ctx, i, 'said', 'says they have paid', 'Check your account, then mark the invoice as paid.')
export const lateNews = (ctx: Ctx, i: Row) => forSeller(ctx, i, 'late', 'has not paid', 'The invoice is more than 5 days late, and they have had two reminders. You can call them, or pause the restaurant in your admin.')

export const testLetter = (ctx: Ctx, to: string): Draft => ours(to, 'Your emails are working', { title: 'Your emails are working', say: [`This is a test from your ${BRAND} admin. Restaurants and their guests now get emails from this address.`], button: ['Open your admin', ctx.site + '/admin'], foot: `Sent by your own ${BRAND} admin.` })
