import type { Hono } from 'hono'
import { z } from 'zod'
import type { Billing, Invoice } from '../shared/types.ts'
import { Fail, id, type Ctx, type Row } from './core.ts'
import { body, currency, int, str, type Env } from './input.ts'
import type { Stmt } from './db.ts'
import * as L from './letters.ts'
import { notify, queue } from './mail.ts'
import type { Tools } from './owner.ts'

const DAY = 86400e3
/** How long a restaurant has to pay an invoice. */
const DUE_DAYS = 7
/** The same day next month. Invoices only start on days 1 to 28, so every month has one. */
export const nextMonth = (ms: number) => { const d = new Date(ms); d.setUTCMonth(d.getUTCMonth() + 1); return d.getTime() }
const toInvoice = (x: Row): Invoice => ({ id: x.id, number: x.number, amount: x.amount, currency: x.currency, from: x.starts, to: x.ends, due: x.due, created: x.created, said: x.said, ref: x.ref, paid: x.paid })

/** How restaurants pay the seller, in the seller's own words. */
async function payInfo(c: Ctx): Promise<{ how: string; link: string }> {
  const o = new Map((await c.db.all("SELECT key,value FROM options WHERE key IN('pay_how','pay_link')")).map(x => [x.key as string, x.value as string]))
  return { how: o.get('pay_how') ?? '', link: o.get('pay_link') ?? '' }
}
/** Writes the invoices whose day has come. Running it twice changes nothing, because each one moves the date on. */
export async function writeInvoices(c: Ctx) {
  const now = Date.now(); let made = 0
  for (const x of await c.db.all("SELECT id FROM restaurants WHERE status='active' AND demo=0 AND price>0 AND bill_next<=?", now)) await c.db.tx(async () => {
    const r = await c.db.get("SELECT * FROM restaurants WHERE id=? AND status='active' AND price>0 AND bill_next<=?", x.id, now); if (!r) return
    const number = Number((await c.db.get('SELECT COALESCE(MAX(number),1000) n FROM invoices'))!.n) + 1
    // After a long pause only the current month is billed, not the ones in between.
    let from = r.bill_next as number; while (nextMonth(from) <= now) from = nextMonth(from)
    await c.db.batch([
      ['INSERT INTO invoices(id,rid,number,amount,currency,starts,ends,due,created) VALUES(?,?,?,?,?,?,?,?,?)', id(), r.id, number, r.price, r.price_cur, from, nextMonth(from), now + DUE_DAYS * DAY, now],
      ['UPDATE restaurants SET bill_next=? WHERE id=?', nextMonth(from), r.id]])
    made++
  })
  return made
}
/** New invoices and reminders by email. Each email has a key, so it goes out once. */
export async function invoiceMails(c: Ctx) {
  const now = Date.now(), open = await c.db.all('SELECT * FROM invoices WHERE paid IS NULL AND created>? ORDER BY number', now - 90 * DAY); if (!open.length) return
  const pay = await payInfo(c)
  for (const i of open) {
    if (i.created > now - 3 * DAY) await queue(c, [await L.invoice(c, i, pay)])
    // Somebody who says they have paid is left alone while the seller checks.
    if (i.said) continue
    if (i.due > now && i.due < now + 2 * DAY) await queue(c, [await L.invoiceSoon(c, i, pay)])
    if (i.due < now - 5 * DAY) await queue(c, [await L.invoiceLate(c, i, pay, 2), ...await L.lateNews(c, i)])
    else if (i.due < now) await queue(c, [await L.invoiceLate(c, i, pay, 1)])
  }
}

/** What an owner sees of their own invoices. */
export function ownBilling(st: Hono<Env>, { ctx, owner, noDemo }: Tools) {
  const { db } = ctx
  st.get('/billing', owner, async c => {
    const r = c.get('row'), out: Billing = { price: r.price, currency: r.price_cur ?? r.currency, next: r.price && r.status === 'active' ? r.bill_next : null, invoices: (await db.all('SELECT * FROM invoices WHERE rid=? ORDER BY number DESC LIMIT 60', r.id)).map(toInvoice), ...await payInfo(ctx) }
    return c.json(out)
  })
  st.post('/billing/:id/said', owner, noDemo, async c => {
    const b = await body(c, z.object({ ref: str(120) })), iid = c.req.param('id')!
    if (!await db.run('UPDATE invoices SET said=?,ref=? WHERE id=? AND rid=? AND paid IS NULL', Date.now(), b.ref, iid, c.get('rid'))) throw new Fail(409, 'This invoice is already paid.')
    notify(ctx, async () => L.saidPaid(ctx, (await db.get('SELECT * FROM invoices WHERE id=?', iid))!))
    return c.json({ ok: true })
  })
}

/** The seller's side: agreed prices, invoices and how to pay. */
export function sellerBilling(p: Hono<Env>, ctx: Ctx) {
  const { db } = ctx
  p.get('/billing', async c => c.json({ ...await payInfo(ctx), invoices: (await db.all('SELECT i.*,r.name AS rname FROM invoices i JOIN restaurants r ON r.id=i.rid ORDER BY (i.paid IS NULL) DESC,i.number DESC LIMIT 300')).map(x => ({ ...toInvoice(x), rid: x.rid, name: x.rname })) }))
  p.post('/billing/how', async c => {
    const b = await body(c, z.object({ how: str(1000), link: z.literal('').or(z.url({ protocol: /^https$/, error: 'Paste a payment link that starts with https://.' }).max(400)) }))
    await db.batch([['pay_how', b.how], ['pay_link', b.link]].map(([k, v]): Stmt => ['INSERT INTO options(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v]))
    return c.json({ ok: true })
  })
  p.post('/restaurants/:id/price', async c => {
    const b = await body(c, z.object({ price: int(0, 1e10), currency, first: z.number().int() })), now = Date.now()
    if (b.price && (b.first < now - 32 * DAY || b.first > now + 400 * DAY)) throw new Fail(400, 'Choose a first invoice date within the next year.')
    if (b.price && new Date(b.first).getUTCDate() > 28) throw new Fail(400, 'Choose a day from 1 to 28, so every month has it.')
    if (!await db.run('UPDATE restaurants SET price=?,price_cur=?,bill_next=? WHERE id=? AND demo=0', b.price, b.currency, b.price ? b.first : null, c.req.param('id'))) throw new Fail(404, 'Restaurant not found.')
    if (await writeInvoices(ctx)) notify(ctx, async () => { await invoiceMails(ctx); return [] })
    return c.json({ ok: true })
  })
  p.post('/invoices/:id/:act{paid|unpaid|delete}', async c => {
    const i = await db.get('SELECT * FROM invoices WHERE id=?', c.req.param('id')), act = c.req.param('act'); if (!i) throw new Fail(404, 'That invoice is gone.')
    if (act === 'delete') await db.run('DELETE FROM invoices WHERE id=?', i.id)
    else if (act === 'unpaid') await db.run('UPDATE invoices SET paid=NULL,said=NULL WHERE id=?', i.id)
    else if (await db.run('UPDATE invoices SET paid=? WHERE id=? AND paid IS NULL', Date.now(), i.id)) notify(ctx, async () => [await L.invoicePaid(ctx, i)])
    return c.json({ ok: true })
  })
}
