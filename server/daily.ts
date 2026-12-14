import { blockedReason, toRestaurant, type Ctx } from './core.ts'
import { bookingSoon, trialEnding, trialNews, trialOver } from './letters.ts'
import { deliver, queue } from './mail.ts'
import { invoiceMails, writeInvoices } from './billing.ts'
import { dayRound } from './summary.ts'

const HOUR = 3600e3, DAY = 24 * HOUR
/** Reminders. Safe to run as often as you like: each email carries a key, so it goes out once. */
export async function daily(ctx: Ctx) {
  // Invoices are written even when no mailbox is connected. Owners then see them in their own account.
  await writeInvoices(ctx)
  if (!ctx.post) return
  const { db } = ctx, now = Date.now()
  // The kept keys are what stops an email going out twice, so they stay longer than any reminder could repeat.
  await db.run('DELETE FROM mails WHERE created<?', now - 120 * DAY)
  // 25 hours, so a run that starts a little late misses nobody. Guests who booked a moment ago do not need reminding.
  const soon = await db.all("SELECT b.* FROM bookings b WHERE b.status='booked' AND b.email IS NOT NULL AND b.starts BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM mails m WHERE m.key='soon:'||b.id OR (m.key='booked:'||b.id AND m.created>?)) ORDER BY b.starts LIMIT 500", now + HOUR, now + 25 * HOUR, now - 6 * HOUR)
  for (const b of soon) {
    const row = (await db.get('SELECT * FROM restaurants WHERE id=?', b.rid))!, r = toRestaurant(row)
    if (!blockedReason(r)) await queue(ctx, [await bookingSoon(ctx, row, r, b)])
  }
  const trials = (from: number, to: number) => db.all("SELECT r.*, u.email AS owner, u.name AS owner_name FROM restaurants r JOIN users u ON u.role='owner' AND (u.rid=r.id OR u.id IN(SELECT uid FROM owners WHERE rid=r.id)) WHERE r.status='trial' AND r.demo=0 AND r.trial_ends BETWEEN ? AND ?", from, to)
  const ending = await trials(now, now + 3 * DAY)
  for (const r of ending) await queue(ctx, [await trialEnding(ctx, r.id)])
  await queue(ctx, await trialNews(ctx, ending))
  for (const r of await trials(now - 3 * DAY, now - 1)) await queue(ctx, [await trialOver(ctx, r.id)])
  await invoiceMails(ctx)
  await dayRound(ctx)
  await deliver(ctx)
}
