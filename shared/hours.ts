import type { Happy, HappyNow, Settings } from './types.ts'
import { dayIn, timeIn, zonedToUtc } from './time.ts'

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Monday first, the way most restaurants write their week. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const weekdayOf = (date: string) => new Date(date + 'T12:00Z').getUTCDay()
export const isClosed = (s: { closedDays: number[]; closedDates: string[] }, date: string) => s.closedDays.includes(weekdayOf(date)) || s.closedDates.includes(date)
export function isOpenNow(s: Settings, now: number) {
  const t = timeIn(now, s.tz)
  return !isClosed(s, dayIn(now, s.tz)) && t >= s.open && t < s.close
}

const DAY = 86400e3
/** The offer running right now, and when prices next change, so every screen can refresh at that moment. */
export function happyAt(s: Settings, now: number): { happy: HappyNow | null; refreshAt: number } {
  const h = s.happy, today = dayIn(now, s.tz), tomorrow = dayIn(zonedToUtc(today, '12:00', s.tz) + DAY, s.tz), next = zonedToUtc(tomorrow, '00:00', s.tz)
  if (!h.on || !h.days.includes(weekdayOf(today))) return { happy: null, refreshAt: next }
  const from = zonedToUtc(today, h.from, s.tz), to = zonedToUtc(today, h.to, s.tz)
  if (now < from) return { happy: null, refreshAt: from }
  if (now >= to) return { happy: null, refreshAt: next }
  return { happy: { name: h.name, pct: h.pct, categories: h.categories, to: h.to }, refreshAt: to }
}
/** Price after the running offer. An offer without categories covers the whole menu. */
export const offer = (h: HappyNow | null, categoryId: string, price: number) => h && (!h.categories.length || h.categories.includes(categoryId)) ? Math.round((price * (100 - h.pct)) / 100) : price

/** Collection times for one day, every 15 minutes. Today starts after the kitchen's notice period. */
export function pickupTimes(s: Settings, date: string, now: number): string[] {
  if (isClosed(s, date)) return []
  const out: string[] = []
  for (let m = 0; m < 1440; m += 15) {
    const t = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    if (t >= s.open && t < s.close && zonedToUtc(date, t, s.tz) >= now + s.takeawayLead * 60e3) out.push(t)
  }
  return out
}

const list = (a: string[]) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)
export const dayList = (d: number[]) => d.length === 7 ? 'Every day' : list(WEEK.filter(x => d.includes(x)).map(x => WEEKDAYS[x]))
export const happyWhat = (h: Pick<Happy, 'pct' | 'categories'>, cats: { id: string; name: string }[]) => `${h.pct}% off ${h.categories.length ? list(cats.filter(c => h.categories.includes(c.id)).map(c => c.name.toLowerCase())) : 'the whole menu'}`
export const allDay = (h: Pick<Happy, 'from' | 'to'>) => h.from === '00:00' && h.to === '23:59'
