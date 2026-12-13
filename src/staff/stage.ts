import type { Visit } from '../../shared/types.ts'
import { dayIn, timeIn } from '../../shared/time.ts'

/** Where a takeaway order is. */
export type Stage = 'new' | 'cooking' | 'ready'
export const stageOf = (v: Visit): Stage => v.orders.some(o => o.status === 'placed') ? 'new' : v.orders.some(o => o.items.some(i => i.status === 'cooking')) ? 'cooking' : 'ready'
/** A time, with the day in front when it is not today. */
export const clockDay = (at: number, now: number, tz: string) => (dayIn(at, tz) === dayIn(now, tz) ? '' : new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).format(at) + ', ') + timeIn(at, tz)
