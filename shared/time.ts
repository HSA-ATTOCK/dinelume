const cache = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string) {
  let f = cache.get(tz)
  if (!f) cache.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })))
  return f
}
function parts(ms: number, tz: string) {
  const p = Object.fromEntries(fmt(tz).formatToParts(ms).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, utc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) }
}
export const dayIn = (ms: number, tz: string) => parts(ms, tz).date
export const timeIn = (ms: number, tz: string) => parts(ms, tz).time
/** Wall-clock date and time in a zone to a UTC timestamp. */
export function zonedToUtc(date: string, time: string, tz: string): number {
  const want = Date.parse(`${date}T${time}:00Z`)
  let guess = want
  for (let i = 0; i < 2; i++) guess += want - parts(guess, tz).utc
  return guess
}
/** Whether a birthday, written as month and day, falls within three days of today. */
export function birthdayNear(birthday: string, now: number, tz: string) {
  const noon = zonedToUtc(dayIn(now, tz), '12:00', tz), days = Array.from({ length: 7 }, (_, i) => dayIn(noon + (i - 3) * 86400e3, tz).slice(5))
  return days.includes(birthday) || (birthday === '02-29' && days.includes('02-28') && days.includes('03-01'))
}
/** The Monday of the week a date is in. */
export const mondayOf = (date: string) => { const d = new Date(date + 'T12:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
export const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T12:00Z') + n * 86400e3).toISOString().slice(0, 10)
export function mmss(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'), ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
