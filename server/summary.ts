import { addDays, birthdayNear, dayIn, timeIn, zonedToUtc } from '../shared/time.ts'
import type { Restaurant } from '../shared/types.ts'
import { blockedReason, token, toRestaurant, type Ctx, type Row } from './core.ts'
import { birthdayLetter, dayLetter, welcomeLetter } from './letters.ts'
import { queue } from './mail.ts'

const DAY = 86400e3
export interface DayNumbers {
  day: string; sales: number; before: number; tips: number; bills: number; guests: number; best: { name: string; qty: number }[]
  busiest: number | null; low: { name: string; stars: number; text: string }[]; rating: number | null; stock: string[]; cards: number
}
/** Everything the daily email says about one finished day. Null when nobody came. */
export async function dayNumbers(c: Ctx, r: Restaurant, day: string): Promise<DayNumbers | null> {
  const tz = r.settings.tz, at = (d: string) => zonedToUtc(d, '00:00', tz), a = at(day), b = at(addDays(day, 1)), { db } = c
  const [pays, before, guests, best, reviews, stock, cards] = await Promise.all([
    db.all("SELECT amount,tip,created FROM payments WHERE rid=? AND status='confirmed' AND created>=? AND created<?", r.id, a, b),
    db.get("SELECT COALESCE(SUM(amount),0) n FROM payments WHERE rid=? AND status='confirmed' AND created>=? AND created<?", r.id, at(addDays(day, -7)), at(addDays(day, -6))),
    db.get('SELECT COALESCE(SUM(guests),0) n FROM visits WHERE rid=? AND opened>=? AND opened<?', r.id, a, b),
    db.all("SELECT MAX(i.name) AS name,SUM(i.qty) qty FROM items i JOIN orders o ON o.id=i.oid WHERE o.rid=? AND o.status='accepted' AND i.status!='cancelled' AND o.created>=? AND o.created<? GROUP BY i.dish ORDER BY qty DESC LIMIT 5", r.id, a, b),
    db.all('SELECT r.stars,r.text,d.name FROM reviews r JOIN diners d ON d.id=r.did WHERE r.rid=? AND r.created>=? AND r.created<? ORDER BY r.stars,r.created', r.id, a, b),
    db.all('SELECT name FROM stock WHERE rid=? AND low>0 AND have<=low ORDER BY lower(name) LIMIT 30', r.id),
    db.get('SELECT COALESCE(SUM(amount),0) n FROM cards WHERE rid=? AND created>=? AND created<?', r.id, a, b),
  ])
  if (!pays.length && !best.length) return null
  const hours = new Map<number, number>(); for (const p of pays) { const h = +timeIn(p.created, tz).slice(0, 2); hours.set(h, (hours.get(h) ?? 0) + p.amount) }
  return {
    day, sales: pays.reduce((n, p) => n + p.amount, 0), before: Number(before!.n), tips: pays.reduce((n, p) => n + p.tip, 0), bills: pays.length, guests: Number(guests!.n), best: best.map(x => ({ name: x.name, qty: Number(x.qty) })),
    busiest: [...hours].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null, low: reviews.filter(x => x.stars <= 3).slice(0, 5) as DayNumbers['low'], rating: reviews.length ? reviews.reduce((n, x) => n + x.stars, 0) / reviews.length : null, stock: stock.map(x => x.name), cards: Number(cards!.n),
  }
}
/** Yesterday's numbers for every open restaurant, and birthday wishes to their members. */
export async function dayRound(c: Ctx) {
  const now = Date.now()
  for (const row of await c.db.all("SELECT * FROM restaurants WHERE demo=0 AND status IN('trial','active')") as Row[]) {
    const r = toRestaurant(row), today = dayIn(now, r.settings.tz); if (blockedReason(r)) continue
    const day = addDays(today, -1), key = `day:${r.id}:${day}`
    if (r.settings.summary && !await c.db.get('SELECT 1 FROM mails WHERE key=?', key)) { const d = await dayNumbers(c, r, day); if (d) await queue(c, [await dayLetter(c, r, d, key)]) }
    if (r.settings.winbackOn) await welcomeBack(c, row, r, now)
    if (!r.settings.birthdayOn) continue
    for (const m of await c.db.all('SELECT * FROM members WHERE rid=? AND birthday IS NOT NULL AND email IS NOT NULL', r.id)) {
      if (!birthdayNear(m.birthday, now, r.settings.tz) || (m.treated && m.treated > now - 300 * DAY)) continue
      if (!m.stop) await c.db.run('UPDATE members SET stop=? WHERE rid=? AND phone=?', m.stop = token(), r.id, m.phone)
      // The week around a birthday can touch two years. Three days on is always in or after the birthday's own year.
      await queue(c, [birthdayLetter(c, row, r, m, `birthday:${r.id}:${m.phone}:${yearOf(m.birthday, today)}`)])
    }
  }
}
/** Members who agreed to offers and stayed away for as long as the owner chose. Each gets one email per absence, at most every 90 days, and a few a day so the mailbox keeps up. */
async function welcomeBack(c: Ctx, row: Row, r: Restaurant, now: number) {
  const s = r.settings, until = now + 30 * DAY
  for (const m of await c.db.all('SELECT * FROM members WHERE rid=? AND news=1 AND email IS NOT NULL AND visits>0 AND last BETWEEN ? AND ? AND (missed IS NULL OR (missed<last AND missed<?)) ORDER BY last DESC LIMIT 40', r.id, now - (s.winbackDays + 180) * DAY, now - s.winbackDays * DAY, now - 90 * DAY)) {
    if (!m.stop) m.stop = token()
    await c.db.run('UPDATE members SET stop=?,missed=?,welcome=? WHERE rid=? AND phone=?', m.stop, now, s.winbackPct ? until : null, r.id, m.phone)
    await queue(c, [welcomeLetter(c, row, r, m, `back:${r.id}:${m.phone}:${m.last}`, until)])
  }
}
const yearOf = (birthday: string, today: string) => { const y = +today.slice(0, 4), m = today.slice(5, 7); return m === '12' && birthday < '02' ? y + 1 : m === '01' && birthday > '12' ? y - 1 : y }
