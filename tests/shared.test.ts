import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { DISHES } from '../src/food/dishes.js'
import { sceneFor, showOf } from '../shared/scenes.ts'
import { chairs, homography, SAMPLE_PLAN } from '../shared/floor.ts'
import { computeBill, digits, money, splitEven, toMajor, toMinor } from '../shared/money.ts'
import { momentAt, slowMoments, type ReplayDay } from '../shared/replay.ts'
import { zonedToUtc, dayIn, timeIn, mmss } from '../shared/time.ts'

describe('bill', () => {
  it('adds discount, service and tax in order', () => {
    const b = computeBill([{ price: 10000, qty: 2, status: 'served' }, { price: 999, qty: 1, status: 'cancelled' }], [{ amount: 5000, tip: 100, status: 'confirmed' }, { amount: 1000, tip: 0, status: 'pending' }], { taxPct: 5, servicePct: 10, discountPct: 10 })
    expect(b).toMatchObject({ subtotal: 20000, discount: 2000, service: 1800, tax: 990, total: 20790, paid: 5000, pending: 1000, remaining: 14790, tips: 100 })
  })
  it('uneven splits still add up', () => {
    for (const [t, n] of [[10000, 3], [1, 4], [99999, 7]]) expect(splitEven(t, n).reduce((a, b) => a + b)).toBe(t)
    expect(splitEven(10000, 3)).toEqual([3334, 3333, 3333])
  })
  it('formats', () => { expect(money(32000, 'INR')).toBe('₹320'); expect(money(1250, 'USD')).toBe('$12.50'); expect(money(500, 'JPY')).toBe('¥500') })
  it('counts the same decimals in every browser', () => {
    const real = Intl.NumberFormat.prototype.resolvedOptions
    // A browser that gives every currency no decimals, as newer ones do for Pakistani rupees.
    Intl.NumberFormat.prototype.resolvedOptions = function () { return { ...real.call(this), maximumFractionDigits: 0 } }
    try { expect(['PKR', 'INR', 'IDR', 'AED', 'KWD', 'JPY'].map(digits)).toEqual([2, 2, 2, 2, 3, 0]) } finally { Intl.NumberFormat.prototype.resolvedOptions = real }
    expect(money(38000, 'PKR')).toMatch(/^Rs\s?380$/); expect(money(38050, 'PKR')).toMatch(/^Rs\s?380\.50$/); expect(toMinor(380, 'PKR')).toBe(38000); expect(toMajor(38000, 'PKR')).toBe(380)
  })
})
describe('floor', () => {
  it('gives every table exactly its seats', () => {
    for (const shape of ['round', 'square', 'rect', 'booth'] as const) for (let seats = 1; seats <= 14; seats++) expect(chairs({ shape, seats, w: 2, d: 1 })).toHaveLength(seats)
  })
  it('undoes perspective', () => {
    const photo = [{ x: 300, y: 200 }, { x: 700, y: 210 }, { x: 980, y: 700 }, { x: 40, y: 690 }]
    const room = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }]
    const to = homography(photo, room)!, back = homography(room, photo)!
    photo.forEach((p, i) => { expect(to(p).x).toBeCloseTo(room[i].x); expect(to(p).y).toBeCloseTo(room[i].y) })
    const q = to(back({ x: 3.2, y: 5.5 })); expect(q.x).toBeCloseTo(3.2); expect(q.y).toBeCloseTo(5.5)
  })
  it('refuses corners in a line', () => expect(homography([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBeNull())
  it('sample tables fit in the room', () => SAMPLE_PLAN.tables.forEach(t => { expect(t.x).toBeLessThan(SAMPLE_PLAN.width); expect(t.y).toBeLessThan(SAMPLE_PLAN.depth) }))
})
describe('time', () => {
  it('round trips zones including daylight saving', () => {
    for (const [d, t, z] of [['2026-12-13', '19:30', 'Asia/Kolkata'], ['2026-07-01', '20:00', 'America/New_York'], ['2026-03-30', '12:15', 'Europe/London']]) {
      const u = zonedToUtc(d, t, z); expect(dayIn(u, z)).toBe(d); expect(timeIn(u, z)).toBe(t)
    }
    expect(mmss(3725000)).toBe('1:02:05')
  })
})

describe('food animations', () => {
  const f = (name: string, veg = true, description = '') => sceneFor({ name, veg, description })?.id ?? null
  it('never shows meat for a vegetarian dish, or the wrong food', () => {
    expect([f('Veg Biryani'), f('Paneer Biryani', false), f('Hyderabadi Biryani', false, 'Saffron rice, chicken'), f('Chicken Biryani'), f('Mutton Biryani', false), f('Prawn Biryani', false), f('Egg Biryani', false)]).toEqual(['biryaniVeg', 'biryaniVeg', 'biryani', 'biryani', 'biryaniMeat', null, null])
    expect([f('Veggie Burger'), f('Aloo Burger', false), f('Chicken Burger', false), f('Beef Burger', false), f('Fish Burger', false)]).toEqual(['burgerGold', 'burgerGold', 'burgerGold', 'burger', null])
    expect([f('Margherita Pizza'), f('Farmhouse Pizza'), f('Pepperoni Pizza', false), f('Chicken Pizza', false)]).toEqual(['pizzaPlain', 'pizzaVeg', 'pizza', 'pizzaChicken'])
    expect([f('Paneer Makhani'), f('Dal Makhani'), f('Butter Chicken', false), f('Paneer Tikka'), f('Seekh Kebab Platter', false), f('Veg Seekh Kebab'), f('Garlic Naan'), f('Butter Naan'), f('Sweet Lassi'), f('Mango Lassi'), f('Rose Lassi'), f('Gulab Jamun'), f('Tomato Shorba')]).toEqual(['makhani', null, 'curryChicken', null, 'kebab', null, 'naan', 'naanPlain', 'lassiPlain', 'lassi', null, 'jamun', null])
  })
  it('puts popular dishes first, shows each food once and keeps menu order', () => {
    const d = (name: string, popular = false) => ({ name, popular, veg: true, description: '' })
    expect(showOf([d('Veg Biryani'), d('Paneer Biryani', true), d('Dal Makhani'), d('Garlic Naan'), d('Mango Lassi', true)], 2).map(x => x.dish.name)).toEqual(['Paneer Biryani', 'Mango Lassi'])
  })
  it('has a drawing for every match', () => { for (const id of ['biryani', 'biryaniVeg', 'biryaniMeat', 'pizza', 'pizzaPlain', 'pizzaVeg', 'pizzaChicken', 'burger', 'burgerGold', 'jamun', 'naan', 'naanPlain', 'lassi', 'lassiPlain', 'shake', 'kebab', 'makhani', 'curryChicken']) expect(DISHES[id], id).toBeTruthy() })
})

describe('dishes on the table', () => {
  it('has a 3D file for every dish scene', () => { for (const id of Object.keys(DISHES)) expect(readFileSync(`public/ar/${id}.glb`).subarray(0, 4).toString(), id).toBe('glTF') })
})
describe('replay', () => {
  const M = 60e3, d: ReplayDay = { date: 'x', tz: 'UTC', from: 0, to: 60 * M, visits: [{ id: 'v', tableIds: ['a', 'b'], guests: 5, from: 0, to: 50 * M }], orders: [{ visitId: 'v', number: 101, created: 5 * M, accepted: 11 * M, due: 20 * M, ready: 32 * M, served: 34 * M }], calls: [{ visitId: 'v', tableId: 'a', kind: 'water', from: 36 * M, to: 41 * M }], payments: [{ at: 45 * M, amount: 900 }] }
  const at = (m: number) => momentAt(d, m * M, { a: 4, b: 4 })
  it('rebuilds every stage of a visit', () => {
    expect([1, 8, 15, 27, 33, 35, 38].map(m => at(m).tables.a.tone + at(m).tables.a.sub)).toEqual(['ordering', 'ordering', 'cooking', 'cookingFood late', 'cookingFood ready', 'eating', 'helpWater'])
    expect(at(1)).toMatchObject({ guests: 5, taken: 2, sales: 0 }); expect(at(1).tables.b.seated).toBe(1); expect(at(55)).toMatchObject({ taken: 0, sales: 900 })
  })
  it('finds the slow moments in order', () => expect(slowMoments(d).map(x => [x.kind, x.minutes])).toEqual([['accept', 6], ['food', 12], ['call', 5]]))
})
