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
export function mmss(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'), ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
