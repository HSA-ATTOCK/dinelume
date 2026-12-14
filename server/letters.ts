import { BRAND, TRIAL_DAYS } from '../shared/config.ts'
import { money } from '../shared/money.ts'
import { dayIn, timeIn } from '../shared/time.ts'
import type { Order, Restaurant, Role, Visit } from '../shared/types.ts'
import { sha, token, type Ctx, type Row } from './core.ts'
import type { Draft } from './mail.ts'
import { siteOf } from './site.ts'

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
function toGuest(ctx: Ctx, row: Row, r: Restaurant, to: string | null, subject: string, b: Omit<Body, 'foot'>, x: Partial<Draft> = {}): Draft | null {
  return !to || r.demo ? null : { to, subject, from: r.name, reply: siteOf(row).email || r.settings.alertEmail || null, rid: r.id, guest: true, ...draw(lookOf(ctx, r), { ...b, foot: guestFoot(r) }), ...x }
}
/** From us to a restaurant, about something a guest did. */
async function alert(ctx: Ctx, r: Restaurant, subject: string, b: Omit<Body, 'foot'>, x: Partial<Draft> = {}): Promise<Draft | null> {
  if (r.demo || !r.settings.alerts) return null
  const to = r.settings.alertEmail || (await ownerOf(ctx, r.id))?.email
  return to ? { to, subject, rid: r.id, ...draw(lookOf(ctx, r), { ...b, foot: 'You can turn these alerts off, or send them to another address, under Settings.' }), ...x } : null
}
const ownerOf = (ctx: Ctx, rid: string) => ctx.db.get("SELECT * FROM users WHERE rid=? AND role='owner'", rid)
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

const JOB: Record<Role, string> = { owner: 'the owner', manager: 'a manager', waiter: 'a waiter', kitchen: 'the kitchen', platform: 'the admin' }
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
  const b = v.bill, $ = (x: number) => money(x, r.currency), all: [string, number][] = [['Discount', -b.discount], ['Service', b.service], ['Tax', b.tax]], extra = all.filter(([, x]) => x).map(([k, x]) => [k, $(x)] as [string, string])
  return [...extra.length ? [['Subtotal', $(b.subtotal)] as [string, string], ...extra] : [], ['Total', $(b.total)]]
}
/** What a takeaway will cost. Before staff accept it, nothing is on the bill yet. */
function expected(r: Restaurant, v: Visit): [string, string][] {
  if (v.orders[0].status !== 'placed') return sums(r, v)
  const sum = v.orders[0].items.reduce((x, i) => x + i.price * i.qty, 0), tax = Math.round(sum * r.settings.taxPct / 100)
  return [...tax ? [['Tax', money(tax, r.currency)] as [string, string]] : [], ['Total', money(sum + tax, r.currency)]]
}
const pickup = (r: Restaurant, t: Row) => ({ top: 'Collect', main: timeIn(t.pickup, r.settings.tz), under: longDay(t.pickup, r.settings.tz) })
const follow = (ctx: Ctx, t: Row): [string, string] => ['Follow your order', `${ctx.site}/pickup/${t.code}`]
/** `t` is a row of the takeaway table and `v` its visit. */
export async function takeawaySent(ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit): Promise<(Draft | null)[]> {
  const o = v.orders[0], lines = dishes(r, v.orders), notes = o.items.filter(i => i.note).map(i => [`Note for ${i.name}`, i.note] as [string, string])
  return [
    toGuest(ctx, row, r, t.email, `We sent your order to ${r.name}`, { title: 'We sent your order', say: [hi(t.name), `${r.name} will confirm it in a moment. We will email you then.`], facts: [['Order number', String(o.number)]], lines, sums: expected(r, v), button: follow(ctx, t), after: ['You pay at the restaurant when you collect.'] }),
    await alert(ctx, r, `New takeaway order ${o.number}`, { title: `New takeaway order ${o.number}`, say: ['The guest is waiting for you to accept it.'], big: t.asap ? { ...pickup(r, t), top: 'As soon as possible' } : pickup(r, t), facts: [['Name', t.name], ['Phone', t.phone], ...notes], lines, sums: expected(r, v), button: ['Accept or decline', ctx.site + '/app/takeaway'] }, { until: Date.now() + 2 * 3600e3 }),
  ]
}
export function takeawayAnswered(ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit, yes: boolean): Draft | null {
  const o = v.orders[0], at = { ...t, pickup: t.asap && o.dueAt ? o.dueAt : t.pickup }
  return yes
    ? toGuest(ctx, row, r, t.email, `${r.name} confirmed your order ${o.number}`, { title: 'Your order is confirmed', say: [hi(t.name), `Show order number ${o.number} at the counter.`], big: pickup(r, at), lines: dishes(r, v.orders), sums: sums(r, v), button: follow(ctx, t), after: ['You pay at the restaurant when you collect.'] }, { key: 'yes:' + v.id })
    : toGuest(ctx, row, r, t.email, `${r.name} could not take your order`, { title: 'The restaurant could not take this order', say: [hi(t.name), `We are sorry. Order ${o.number} was declined, and you have not paid anything.`], button: ['Order again', `${ctx.site}/order/${r.slug}`] })
}
export const takeawayReady = (ctx: Ctx, row: Row, r: Restaurant, t: Row, v: Visit) => toGuest(ctx, row, r, t.email, `Your order at ${r.name} is ready`, { title: 'Your order is ready', say: [hi(t.name), `It is packed and waiting at ${r.name}.`], big: { top: 'Show this number', main: String(v.orders[0].number), under: 'at the counter' }, button: follow(ctx, t) }, { key: 'ready:' + v.id, until: Date.now() + 2 * 3600e3 })
export const takeawayCancelled = (ctx: Ctx, r: Restaurant, t: Row, v: Visit) => alert(ctx, r, `Cancelled: takeaway order ${v.orders[0].number}`, { title: `Order ${v.orders[0].number} was cancelled`, say: [`${t.name} cancelled before you accepted it. You do not need to do anything.`] })
export function receipt(ctx: Ctx, row: Row, r: Restaurant, v: Visit, to: string | null, table: string, x: Partial<Draft> = {}): Draft | null {
  const b = v.bill, tz = r.settings.tz, $ = (a: number) => money(a, r.currency), left = b.total - b.paid
  return toGuest(ctx, row, r, to, `Your receipt from ${r.name}`, {
    title: left > 0 ? 'Your bill so far' : 'Thank you for coming', say: [left > 0 ? `${$(left)} is still to pay.` : `Here is your receipt from ${r.name}.`], facts: [['Date', `${longDay(v.openedAt, tz)}, ${timeIn(v.openedAt, tz)}`], [table ? 'Table' : 'Takeaway', table || `Order ${v.orders[0]?.number}`]], lines: dishes(r, v.orders.filter(o => o.status === 'accepted')), sums: sums(r, v),
    after: b.paid ? [`Paid: ${$(b.paid)}${b.tips ? `, plus a tip of ${$(b.tips)}` : ''}.`] : [],
  }, x)
}
export const badReview = (ctx: Ctx, r: Restaurant, did: string, b: { stars: number; text: string }, who: string, table: string) => alert(ctx, r, `A guest gave ${n(b.stars, 'star')}`, { title: `A guest gave ${n(b.stars, 'star')}`, say: [b.text || 'They did not write anything.'], facts: [['Guest', who], ['Table', table]], after: ['They may still be in the restaurant. A quick word now can turn the evening around.'] }, { key: 'review:' + did })
export const testLetter = (ctx: Ctx, to: string): Draft => ours(to, 'Your emails are working', { title: 'Your emails are working', say: [`This is a test from your ${BRAND} admin. Restaurants and their guests now get emails from this address.`], button: ['Open your admin', ctx.site + '/admin'], foot: `Sent by your own ${BRAND} admin.` })
