import nodemailer from 'nodemailer'
import { BRAND } from '../shared/config.ts'
import type { Ctx } from './core.ts'
import { id } from './core.ts'
import type { Stmt } from './db.ts'

export interface Letter { to: string; from: string; reply: string | null; subject: string; html: string; text: string }
/** Hands one finished email to a mail service. */
export interface Post { send(l: Letter): Promise<void> }
/** An email that is ready to queue. The same `key` is only ever sent once. `until` is when it stops being worth sending. */
export interface Draft extends Omit<Letter, 'from' | 'reply'> { from?: string; reply?: string | null; rid?: string | null; key?: string; until?: number; guest?: boolean }

/** Any mailbox that offers SMTP works. With only a user and a password it is taken to be Gmail. */
export function openPost(env: NodeJS.ProcessEnv): Post | null {
  const user = env.MAIL_USER?.trim(), host = env.MAIL_HOST?.trim() || 'smtp.gmail.com', gmail = host === 'smtp.gmail.com'
  // Google shows app passwords in groups of four with spaces between them.
  const pass = gmail ? env.MAIL_PASSWORD?.replace(/\s/g, '') : env.MAIL_PASSWORD
  if (!user || !pass) return null
  const address = env.MAIL_FROM?.trim() || user, port = Number(env.MAIL_PORT) || 465
  // 465, and the 2465 some services offer, are encrypted from the first byte. Every other port has to switch to encryption first.
  const secure = /465$/.test(String(port))
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(address)) { console.error('Emails are off: set MAIL_FROM to the address they should come from.'); return null }
  const t = nodemailer.createTransport({ host, port, secure, requireTLS: !secure, auth: { user, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000 })
  return {
    send: async l => { await t.sendMail({ from: { name: l.from, address }, to: l.to, replyTo: l.reply ?? undefined, subject: l.subject, html: l.html, text: l.text, headers: { 'Auto-Submitted': 'auto-generated' } }) },
  }
}
/** What went wrong, for the person who set the mailbox up. */
export function why(e: unknown): string {
  const x = e as { code?: string; responseCode?: number; message?: string }
  if (x.code === 'EAUTH') return 'The mailbox refused the sign-in. Check MAIL_USER and MAIL_PASSWORD. Gmail needs an app password, not your normal one.'
  if (['ESOCKET', 'ETIMEDOUT', 'ECONNECTION', 'EDNS', 'ECONNREFUSED'].includes(x.code ?? '')) return 'The mail service did not answer. Check MAIL_HOST and MAIL_PORT.'
  if (x.code === 'EENVELOPE') return 'The mail service refused this address.'
  return (x.message ?? 'Unknown problem').slice(0, 200)
}

const HOUR = 3600e3
/**
 * Writes emails after the answer has gone out. Nothing in here can slow down or break what the guest or the staff did.
 * Call it after a transaction has finished, never inside one.
 */
export function notify(ctx: Ctx, write: () => Promise<(Draft | null | undefined | false)[]>) {
  if (ctx.post) ctx.later((async () => { if (await queue(ctx, await write())) await deliver(ctx) })().catch(e => console.error('An email could not be written', e)))
}
export async function queue(ctx: Ctx, list: (Draft | null | undefined | false)[]) {
  const now = Date.now(), rows: Stmt[] = []
  for (const d of list) {
    if (!d || d.to.endsWith('.invalid')) continue
    // Guests type these addresses themselves, so nobody can flood a stranger with them.
    if (d.guest && await ctx.limit.check('mail:' + d.to, 15, HOUR).then(() => false, () => true)) continue
    rows.push(['INSERT INTO mails(id,key,rid,sender,reply,recipient,subject,html,text,created,next,until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      id(), d.key ?? null, d.rid ?? null, d.from ?? BRAND, d.reply ?? null, d.to, d.subject.replace(/\s+/g, ' ').slice(0, 180), d.html, d.text, now, now, d.until ?? now + 24 * HOUR])
  }
  await ctx.db.batch(rows)
  return rows.length
}
/** Sends what is waiting. One that fails is tried again later, up to five times. */
export async function deliver(ctx: Ctx) {
  const { db, post } = ctx; if (!post) return
  for (let round = 0; round < 10; round++) {
    const now = Date.now()
    const list = await db.all('UPDATE mails SET tries=tries+1,next=? WHERE id IN(SELECT id FROM mails WHERE sent IS NULL AND next<=? AND until>? AND tries<5 ORDER BY created LIMIT 5 FOR UPDATE SKIP LOCKED) RETURNING *', now + 5 * 60e3, now, now)
    await Promise.all(list.map(async m => {
      const bad = await post.send({ to: m.recipient, from: m.sender, reply: m.reply, subject: m.subject, html: m.html, text: m.text }).then(() => null, why)
      // Once it has gone, only who, what and when are kept.
      if (bad === null) await db.run("UPDATE mails SET sent=?,error=NULL,html='',text='' WHERE id=?", Date.now(), m.id)
      else { console.error('An email was not sent:', bad); await db.run('UPDATE mails SET error=? WHERE id=?', bad, m.id) }
    }))
    if (list.length < 5) return
  }
}
