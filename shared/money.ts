import type { Bill, OrderItem, Payment } from './types.ts'

// Prices are stored in the smallest unit, so every phone and the server must agree how many decimals a currency has.
// Browsers do not (some give Pakistani rupees two, newer ones none), so this is the list of ISO 4217. All others have two.
const DIGITS: Record<string, number> = Object.fromEntries(Object.entries({ 0: 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF', 3: 'BHD IQD JOD KWD LYD OMR TND', 4: 'CLF UYW' }).flatMap(([n, l]) => l.split(' ').map(c => [c, +n])))
export const digits = (cur: string) => DIGITS[cur] ?? 2
export function money(minor: number, cur: string) {
  const d = digits(cur), v = minor / 10 ** d
  return new Intl.NumberFormat('en', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: Number.isInteger(v) ? 0 : d, maximumFractionDigits: d }).format(v)
}
export const toMinor = (major: number, cur: string) => Math.round(major * 10 ** digits(cur))
export const toMajor = (minor: number, cur: string) => minor / 10 ** digits(cur)

type Line = Pick<OrderItem, 'price' | 'qty' | 'status'>
export function computeBill(lines: Line[], payments: Pick<Payment, 'amount' | 'tip' | 'status'>[], o: { taxPct: number; servicePct: number; discountPct: number; fee?: number }): Bill {
  const subtotal = lines.filter(l => l.status !== 'cancelled').reduce((s, l) => s + l.price * l.qty, 0)
  const discount = Math.round((subtotal * o.discountPct) / 100)
  const net = subtotal - discount
  const service = Math.round((net * o.servicePct) / 100)
  const tax = Math.round(((net + service) * o.taxPct) / 100)
  const fee = subtotal ? o.fee ?? 0 : 0, total = net + service + tax + fee
  const sum = (st: string, k: 'amount' | 'tip') => payments.filter(p => p.status === st).reduce((s, p) => s + p[k], 0)
  const paid = sum('confirmed', 'amount'), pending = sum('pending', 'amount')
  return { fee, subtotal, service, tax, discount, total, paid, pending, remaining: Math.max(0, total - paid - pending), tips: sum('confirmed', 'tip') }
}

/** Splits so the parts always add back up to the total. Earlier people carry the odd units. */
export function splitEven(total: number, n: number): number[] {
  const base = Math.floor(total / n), extra = total - base * n
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0))
}
/** Share of the total for what one person ordered, with tax, service and discount spread evenly. */
export const shareOf = (mine: number, subtotal: number, total: number) => (subtotal ? Math.round((mine / subtotal) * total) : 0)
