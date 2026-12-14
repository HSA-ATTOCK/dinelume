import { BLANK_PLAN, CAFE_PLAN, SAMPLE_PLAN, type FloorPlan } from '../shared/floor.ts'
import { MOST, TRIAL_DAYS } from '../shared/config.ts'
import { EMPTY_SITE, type Site } from '../shared/types.ts'
import type { Dish, Settings } from '../shared/types.ts'
import { addDays, dayIn, mondayOf, zonedToUtc } from '../shared/time.ts'
import { DEFAULT_SETTINGS, Fail, hashPass, id, toRestaurant, token, type Ctx } from './core.ts'
import type { Stmt } from './db.ts'
import { newCode } from './cards.ts'
import { demoWords } from './demo-words.ts'
import { acceptOrder, addDiner, menuOf, openVisit, placeOrder } from './service.ts'

export async function syncTables(c: Ctx, rid: string, plan: FloorPlan) {
  if (plan.tables.length > MOST.tables) throw new Fail(400, `A hall can have up to ${MOST.tables} tables.`)
  const keep = new Set(plan.tables.map(t => t.id))
  for (const t of await c.db.all('SELECT id,label FROM tables WHERE rid=? AND live=1', rid)) {
    if (keep.has(t.id)) continue
    if ((await c.db.all('SELECT tids FROM visits WHERE rid=? AND closed IS NULL', rid)).some(v => JSON.parse(v.tids).includes(t.id))) throw new Fail(409, `Table ${t.label} has guests now. Close it before removing it.`)
    if (await c.db.get("SELECT 1 FROM bookings WHERE rid=? AND tid=? AND status='booked' AND ends>?", rid, t.id, Date.now())) throw new Fail(409, `Table ${t.label} has an upcoming booking. Cancel or move it first.`)
    await c.db.run('UPDATE tables SET live=0 WHERE rid=? AND id=?', rid, t.id)
  }
  await c.db.batch(plan.tables.map((t): Stmt => ['INSERT INTO tables(rid,id,label,seats,qr) VALUES(?,?,?,?,?) ON CONFLICT(rid,id) DO UPDATE SET label=excluded.label,seats=excluded.seats,live=1', rid, t.id, t.label, t.seats, token().slice(0, 16)]))
}

export interface NewRestaurant { name: string; ownerName: string; email: string; password: string; currency: string; tz: string; color?: string; phone?: string; start?: 'hall' | 'cafe' | 'blank' }
/** One restaurant, without anybody who can sign in to it yet. */
export async function makePlace(c: Ctx, n: { name: string; currency: string; color?: string; start?: NewRestaurant['start']; settings: Settings }, waits: boolean, sections = true) {
  const rid = id(), base = n.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'restaurant'
  let slug = base
  for (let i = 2; await c.db.get('SELECT 1 FROM restaurants WHERE slug=?', slug); i++) slug = `${base}-${i}`
  const plan = { hall: SAMPLE_PLAN, cafe: CAFE_PLAN, blank: BLANK_PLAN }[n.start ?? 'cafe']
  await c.db.run('INSERT INTO restaurants(id,slug,name,color,currency,status,trial_ends,settings,floor,created) VALUES(?,?,?,?,?,?,?,?,?,?)', rid, slug, n.name, n.color ?? '#ff5a2b', n.currency, waits ? 'pending' : 'trial', waits ? 0 : Date.now() + TRIAL_DAYS * 86400e3, JSON.stringify(n.settings), JSON.stringify(plan), Date.now())
  await syncTables(c, rid, plan)
  if (sections) await c.db.batch(['Starters', 'Mains', 'Drinks', 'Desserts'].map((x, i): Stmt => ['INSERT INTO categories(id,rid,name,sort) VALUES(?,?,?,?)', id(), rid, x, i]))
  return rid
}
/** Someone who signs up by themselves waits for approval. The free trial starts when they are let in. */
export async function createRestaurant(c: Ctx, n: NewRestaurant, waits = false) {
  return await c.db.tx(async () => {
    if (await c.db.get('SELECT 1 FROM users WHERE email=?', n.email)) throw new Fail(409, 'That email already has an account. Sign in instead.')
    const rid = await makePlace(c, { ...n, settings: { ...DEFAULT_SETTINGS, tz: n.tz, phone: n.phone ?? '' } }, waits)
    const uid = id()
    await c.db.run('INSERT INTO users(id,rid,email,name,pass,role) VALUES(?,?,?,?,?,?)', uid, rid, n.email, n.ownerName, hashPass(n.password), 'owner')
    return { rid, uid }
  })
}

/** Makes the seller's own login when there is none yet. Says whether it made one. */
export async function ensurePlatform(c: Ctx, email: string, pass: string) {
  if (await c.db.get("SELECT 1 FROM users WHERE role='platform'")) return false
  return !!await c.db.run("INSERT INTO users(id,email,name,pass,role) VALUES(?,?,?,?,'platform') ON CONFLICT DO NOTHING", id(), email.toLowerCase(), 'Platform admin', hashPass(pass))
}

// ---- demo restaurant
type D = Partial<Omit<Dish, 'id' | 'categoryId' | 'soldOut'>> & { k: string; name: string; price: number; deal?: [string, number] }
const MENU: Record<string, D[]> = {
  Starters: [
    { k: 'tikka', name: 'Paneer Tikka', description: 'Charred paneer, peppers and onion with mint chutney', price: 290, station: 'Tandoor', spice: 2, allergens: ['Dairy'], prepMin: 12, art: { kind: 'skewer', hue: 22 }, popular: true },
    { k: 'chaat', name: 'Pomegranate Chaat', description: 'Crisp pastry, chickpeas, yoghurt and tamarind', price: 180, station: 'Curry', spice: 1, allergens: ['Gluten', 'Dairy'], prepMin: 6, art: { kind: 'salad', hue: 345 } },
    { k: 'shorba', name: 'Tomato Shorba', description: 'Roasted tomato broth with cumin', price: 160, station: 'Curry', spice: 1, prepMin: 7, art: { kind: 'soup', hue: 12 } },
  ],
  Mains: [
    { k: 'makhani', name: 'Paneer Makhani', description: 'Paneer in a slow tomato and butter gravy', price: 320, station: 'Curry', spice: 2, allergens: ['Dairy', 'Nuts'], prepMin: 15, sizes: [{ name: 'Half', price: 320 }, { name: 'Full', price: 520 }], art: { kind: 'curry', hue: 18 }, popular: true, deal: ['lassi', 99] },
    { k: 'dal', name: 'Dal Makhani', description: 'Black lentils simmered overnight', price: 280, station: 'Curry', spice: 1, allergens: ['Dairy'], prepMin: 12, art: { kind: 'curry', hue: 28 } },
    { k: 'biryani', name: 'Hyderabadi Biryani', description: 'Saffron rice, chicken, fried onion and raita', price: 380, station: 'Curry', spice: 3, allergens: ['Dairy'], veg: false, prepMin: 18, art: { kind: 'rice', hue: 40 }, popular: true },
    { k: 'kebab', name: 'Seekh Kebab Platter', description: 'Minced lamb kebabs from the tandoor', price: 420, station: 'Tandoor', spice: 2, veg: false, prepMin: 16, art: { kind: 'skewer', hue: 10 } },
  ],
  Breads: [
    { k: 'naan', name: 'Garlic Naan', description: 'Blistered in the tandoor, brushed with butter', price: 70, station: 'Tandoor', spice: 0, allergens: ['Gluten', 'Dairy'], prepMin: 6, art: { kind: 'bread', hue: 36 }, popular: true },
    { k: 'roti', name: 'Tandoori Roti', description: 'Whole wheat, crisp at the edges', price: 40, station: 'Tandoor', allergens: ['Gluten'], prepMin: 5, art: { kind: 'bread', hue: 30 } },
  ],
  Drinks: [
    { k: 'lassi', name: 'Mango Lassi', description: 'Thick, cold and not too sweet', price: 120, station: 'Drinks', allergens: ['Dairy'], prepMin: 4, art: { kind: 'drink', hue: 42 }, popular: true },
    { k: 'chai', name: 'Masala Chai', description: 'Cardamom, ginger and clove', price: 60, station: 'Drinks', allergens: ['Dairy'], prepMin: 5, art: { kind: 'cup', hue: 26 } },
    { k: 'anaar', name: 'Anaar Cooler', description: 'Pomegranate, lime and soda', price: 140, station: 'Drinks', prepMin: 3, art: { kind: 'drink', hue: 345 } },
  ],
  Desserts: [
    { k: 'jamun', name: 'Gulab Jamun', description: 'Two, served warm in rose syrup', price: 80, station: 'Drinks', allergens: ['Dairy', 'Gluten'], prepMin: 4, art: { kind: 'dessert', hue: 16 } },
    { k: 'kulfi', name: 'Pistachio Kulfi', description: 'Dense frozen milk with pistachio', price: 130, station: 'Drinks', allergens: ['Dairy', 'Nuts'], prepMin: 3, art: { kind: 'dessert', hue: 95 } },
  ],
}

const DEMO_SITE: Site = {
  ...EMPTY_SITE, on: true, headline: 'Dinner from the tandoor, every night', hoursNote: 'The tandoor is lit all evening.',
  story: 'Anaar means pomegranate. You will find it in the chaat, in the cooler and on the tree by the door.\n\nOur breads go into the clay oven when you order them. The dal has been on since morning. Come hungry, bring friends, and take the long table if there are eight of you.\n\nAnaar House is a sample restaurant.',
}

/** Ingredients of the demo: unit, how much is there, when it is low, and the price in rupees. Amounts are in thousandths. */
const SHELF: Record<string, [string, 'kg' | 'l' | 'piece', number, number, number]> = {
  paneer: ['Paneer', 'kg', 6400, 2000, 360], rice: ['Basmati rice', 'kg', 18500, 5000, 120], chicken: ['Chicken', 'kg', 7200, 3000, 260], lamb: ['Minced lamb', 'kg', 2600, 3000, 720], tomato: ['Tomatoes', 'kg', 9800, 4000, 45], onion: ['Onions', 'kg', 14000, 4000, 38],
  butter: ['Butter', 'kg', 3100, 1000, 560], cream: ['Cream', 'l', 4200, 1500, 240], yoghurt: ['Yoghurt', 'kg', 6800, 2000, 80], flour: ['Wheat flour', 'kg', 22000, 6000, 48], lentils: ['Black lentils', 'kg', 5400, 2000, 130], chickpeas: ['Chickpeas', 'kg', 4300, 1500, 95],
  mango: ['Mango pulp', 'l', 3900, 1500, 180], milk: ['Milk', 'l', 12500, 5000, 64], tea: ['Tea', 'kg', 900, 300, 520], pomegranate: ['Pomegranate juice', 'l', 1400, 1500, 210], lime: ['Limes', 'piece', 64000, 20000, 6],
}
const RECIPES: Record<string, Record<string, [string, number][]>> = {
  tikka: { '': [['paneer', 180], ['yoghurt', 60], ['onion', 50]] }, chaat: { '': [['chickpeas', 80], ['yoghurt', 70], ['flour', 40], ['pomegranate', 20]] }, shorba: { '': [['tomato', 300], ['butter', 10]] },
  makhani: { Half: [['paneer', 130], ['tomato', 180], ['butter', 25], ['cream', 40]], Full: [['paneer', 240], ['tomato', 320], ['butter', 45], ['cream', 75]] }, dal: { '': [['lentils', 110], ['butter', 30], ['cream', 40], ['tomato', 80]] },
  biryani: { '': [['rice', 180], ['chicken', 260], ['onion', 90], ['yoghurt', 80], ['butter', 20]] }, kebab: { '': [['lamb', 260], ['onion', 60]] }, naan: { '': [['flour', 90], ['butter', 8], ['yoghurt', 15]] }, roti: { '': [['flour', 70]] },
  lassi: { '': [['mango', 90], ['yoghurt', 150], ['milk', 60]] }, chai: { '': [['milk', 120], ['tea', 4]] }, anaar: { '': [['pomegranate', 120], ['lime', 1000]] },
}

/** Fills the demo restaurant afresh. With an age, it does nothing while the demo is younger than that. */
export async function seedDemo(c: Ctx, olderThan = -1): Promise<string> {
  return await c.db.tx(async () => {
    const found = await c.db.get('SELECT * FROM restaurants WHERE demo=1')
    if (found && found.created >= Date.now() - olderThan) return found.id as string
    let rid = found?.id as string
    const settings: Settings = { ...DEFAULT_SETTINGS, taxPct: 5, servicePct: 0, open: '11:00', close: '23:30', tz: 'Asia/Kolkata', wifiName: 'Anaar Guest', wifiPass: 'pomegranate', stations: ['Tandoor', 'Curry', 'Drinks'], address: '14 Lantern Lane (sample address)', phone: '', happy: { on: true, name: 'Sweet deal', from: '00:00', to: '23:59', days: [0, 1, 2, 3, 4, 5, 6], pct: 20, categories: [] }, takeawayOn: true, rewardMode: 'visits', rewardVisits: 6, deliveryOn: true, areas: [{ name: 'Old town', fee: 4000, min: 30000 }, { name: 'Riverside', fee: 7000, min: 50000 }], birthdayOn: true, birthdayPct: 20 }
    if (!found) {
      rid = (await createRestaurant(c, { name: 'Anaar House', ownerName: 'Meera', email: 'owner@demo.invalid', password: token(), currency: 'INR', tz: 'Asia/Kolkata', start: 'hall' })).rid
      for (const [name, role] of [['Rahul', 'waiter'], ['Sana', 'waiter'], ['Chef Imran', 'kitchen']] as const)
        await c.db.run('INSERT INTO users(id,rid,email,name,pass,role) VALUES(?,?,?,?,?,?)', id(), rid, `${id()}@demo.invalid`, name, hashPass(token()), role)
    }
    // A demo made before drivers existed has none yet.
    if (!await c.db.get("SELECT 1 FROM users WHERE rid=? AND role='driver'", rid)) await c.db.run('INSERT INTO users(id,rid,email,name,pass,role) VALUES(?,?,?,?,?,?)', id(), rid, `${id()}@demo.invalid`, 'Ravi', hashPass(token()), 'driver')
    await c.db.batch(['visits', 'bookings', 'orders', 'calls', 'payments', 'reviews', 'members', 'queue', 'dishes', 'categories', 'stock', 'shifts', 'clock', 'cards', 'pushes'].map((t): Stmt => [`DELETE FROM ${t} WHERE rid=?`, rid]))
    await syncTables(c, rid, SAMPLE_PLAN)
    // Rows are collected first and then sent together, which matters when the database is far away.
    const key: Record<string, string> = {}, rows: Stmt[] = []
    for (const l of Object.values(MENU)) for (const d of l) key[d.k] = id()
    Object.entries(MENU).forEach(([cat, list], ci) => {
      const cid = id(); if (cat === 'Desserts') settings.happy.categories = [cid]
      rows.push(['INSERT INTO categories(id,rid,name,sort,tr) VALUES(?,?,?,?,?)', cid, rid, cat, ci, JSON.stringify(demoWords(cat))])
      list.forEach((d, i) => {
        const { k, deal, ...x } = d
        const sizes = (x.sizes ?? []).map(s => ({ ...s, price: s.price * 100 }))
        rows.push(['INSERT INTO dishes(id,rid,cid,data,sort) VALUES(?,?,?,?,?)', key[k], rid, cid, JSON.stringify({ description: '', spice: 0, allergens: [], veg: true, popular: false, photo: null, ...x, tr: demoWords(k), sizes, price: x.price * 100, dealDishId: deal ? key[deal[0]] : null, dealPrice: deal ? deal[1] * 100 : null }), ci * 100 + i])
      })
    })
    settings.rewardDishId = key.lassi
    await c.db.batch(rows.splice(0))
    await c.db.run("UPDATE restaurants SET demo=1,status='active',name='Anaar House',tagline='Tandoor and slow curries',color='#ff5a2b',logo=NULL,hall_photo=NULL,site=?,settings=?,floor=?,created=? WHERE id=?", JSON.stringify(DEMO_SITE), JSON.stringify(settings), JSON.stringify(SAMPLE_PLAN), Date.now(), rid)

    // two weeks of sample history for the owner's charts, customers and replay
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = <T,>(l: readonly T[]) => l[Math.floor(rnd() * l.length)]
    const now = Date.now(), all = (await menuOf(c, rid)).dishes, MIN = 60e3
    const r = toRestaurant((await c.db.get('SELECT * FROM restaurants WHERE id=?', rid))!)
    const rush = [12, 13, 13, 14, 18, 19, 19, 20, 20, 20, 21, 21], pad = (n: number) => String(n).padStart(2, '0')
    const regulars = ['Nadia', 'Vikram', 'Sofia', 'Imtiaz', 'Elena', 'Karan', 'Aisha', 'Tom', 'Reem', 'Lucas'].map((name, i) => ({ name, phone: `000000010${i}`, visits: 0, spent: 0, last: 0 }))
    const waiters = (await c.db.all("SELECT id FROM users WHERE rid=? AND role='waiter'", rid)).map(u => u.id as string)
    let num = 100
    for (let d = 14; d >= 0; d--) {
      const day = dayIn(now - d * 86400e3, settings.tz), wd = new Date(day + 'T12:00Z').getUTCDay(), busy = new Map<string, number>()
      const n = Math.round((wd === 5 || wd === 6 ? 40 : 28) + rnd() * 8)
      const arrivals = Array.from({ length: n }, () => zonedToUtc(day, `${pad(pick(rush))}:${pad(Math.floor(rnd() * 60))}`, settings.tz)).sort((x, y) => x - y)
      for (const at of arrivals) {
        const party = 1 + Math.floor(rnd() * 5), slow = rnd() < 0.12, closed = at + (38 + rnd() * 30 + (slow ? 14 : 0)) * MIN
        // Anything still running now is drawn by the service in progress below.
        if (closed > now - 70 * MIN) continue
        const t = SAMPLE_PLAN.tables.filter(x => x.seats >= party && (busy.get(x.id) ?? 0) < at).sort((x, y) => x.seats - y.seats || rnd() - 0.5)[0]
        if (!t) continue
        busy.set(t.id, closed + 4 * MIN)
        const vid = id(), oid = id(), ordered = at + (4 + rnd() * 5) * MIN, accepted = ordered + (slow && rnd() < 0.5 ? 6 + rnd() * 4 : 0.5 + rnd()) * MIN, due = accepted + 15 * MIN, ready = due + (slow ? 6 + rnd() * 9 : -6 + rnd() * 7) * MIN
        rows.push(['INSERT INTO visits(id,rid,tids,guests,opened,closed) VALUES(?,?,?,?,?,?)', vid, rid, JSON.stringify([t.id]), party, at, closed])
        rows.push(["INSERT INTO orders(id,rid,vid,number,status,created,accepted,due) VALUES(?,?,?,?,'accepted',?,?,?)", oid, rid, vid, ++num, ordered, accepted, due])
        let sum = 0
        // Some dishes call for others, so the suggestions on the menu have something to go by.
        const meal = Array.from({ length: 2 + party }, () => pick(all)), also = (k: string, to: string, p: number) => { if (meal.some(m => m.id === key[k]) && !meal.some(m => m.id === key[to]) && rnd() < p) meal.push(all.find(m => m.id === key[to])!) }
        for (const k of ['makhani', 'dal', 'tikka']) also(k, 'naan', 0.6)
        also('biryani', 'lassi', 0.6); also('kebab', 'roti', 0.5); also('jamun', 'chai', 0.6)
        for (const x of meal) {
          const q = x.price < 10000 ? 2 : 1, p = x.sizes[0]?.price ?? x.price
          sum += p * q
          rows.push(["INSERT INTO items(id,oid,dish,name,size,price,qty,station,status,ready,served) VALUES(?,?,?,?,?,?,?,?,'served',?,?)", id(), oid, x.id, x.name, x.sizes[0]?.name ?? null, p, q, x.station, ready, ready + (1 + rnd() * 2) * MIN])
        }
        if (rnd() < 0.4) { const from = at + rnd() * 25 * MIN, wait = (rnd() < 0.15 ? 4 + rnd() * 6 : 0.5 + rnd() * 1.6) * MIN; rows.push(['INSERT INTO calls(id,rid,vid,tid,kind,created,assigned,assigned_at,done) VALUES(?,?,?,?,?,?,?,?,?)', id(), rid, vid, t.id, pick(['water', 'waiter', 'napkins']), from, pick(waiters), from + wait / 2, from + wait]) }
        rows.push(["INSERT INTO calls(id,rid,vid,tid,kind,created,done) VALUES(?,?,?,?,'bill',?,?)", id(), rid, vid, t.id, closed - 5 * MIN, closed - 3 * MIN])
        const total = sum + Math.round(sum * 0.05)
        rows.push(["INSERT INTO payments(id,rid,vid,amount,tip,method,status,created) VALUES(?,?,?,?,?,?,'confirmed',?)", id(), rid, vid, total, rnd() > 0.5 ? Math.round(sum * 0.1) : 0, pick(['cash', 'card', 'wallet', 'card']), closed - 3 * MIN])
        if (rnd() < 0.2) { const m = pick(regulars); m.visits++; m.spent += total; m.last = closed }
      }
    }
    for (const m of regulars) if (m.visits) rows.push(['INSERT INTO members(rid,phone,name,points,stamps,visits,spent,last) VALUES(?,?,?,?,?,?,?,?)', rid, m.phone, m.name, Math.floor(m.spent / 1000) % 200, m.visits % 6, m.visits, m.spent, m.last])
    // One guest at table 1 has a birthday today.
    const local = dayIn(now, settings.tz); rows.push(['INSERT INTO members(rid,phone,name,points,stamps,visits,spent,last,birthday) VALUES(?,?,?,?,?,?,?,?,?)', rid, '0000000200', 'Dev', 40, 5, 5, 412000, now - 19 * 86400e3, local.slice(5)])
    // Hours worked, the rota for this week and the next, and who is working now.
    const team = await c.db.all("SELECT id,name,role FROM users WHERE rid=? AND role IN('waiter','kitchen','driver') ORDER BY seq", rid), since = now - 4 * 60 * MIN
    const PLAN = [['11:00', '19:00'], ['16:00', '23:30'], ['12:00', '22:00'], ['17:00', '23:00']], works = (i: number, day: string) => (new Date(day + 'T12:00Z').getUTCDay() + i * 2) % 7 > 1
    team.forEach((u, i) => {
      const [from, to] = PLAN[i % 4]
      for (let d = 13; d > 0; d--) { const day = addDays(local, -d), a = zonedToUtc(day, from, settings.tz) + Math.round(rnd() * 12 - 6) * MIN, b = zonedToUtc(day, to, settings.tz) + Math.round(rnd() * 20 - 5) * MIN; if (works(i, day) && b < since) rows.push(['INSERT INTO clock(id,rid,uid,name,started,ended) VALUES(?,?,?,?,?,?)', id(), rid, u.id, u.name, a, b]) }
      for (let d = 0; d < 14; d++) { const day = addDays(mondayOf(local), d); if (works(i, day)) rows.push(['INSERT INTO shifts(id,rid,uid,day,starts,ends,note) VALUES(?,?,?,?,?,?,?)', id(), rid, u.id, day, from, to, i === 1 && d % 7 === 5 ? 'Terrace' : '']) }
      if (i !== 1) rows.push(['INSERT INTO clock(id,rid,uid,name,started) VALUES(?,?,?,?,?)', id(), rid, u.id, u.name, since + i * 7 * MIN])
    })
    for (const [name, amount, rest, message, ago] of [['Nadia', 200000, 200000, 'Happy anniversary', 2], ['Tom', 100000, 34000, '', 16], ['Elena', 150000, 0, 'Thank you for everything', 40]] as const) rows.push(['INSERT INTO cards(id,rid,code,amount,rest,name,message,method,created,expires) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), rid, newCode(), amount, rest, name, message, 'card', now - ago * 86400e3, now + 340 * 86400e3])

    await c.db.batch(rows.splice(0))

    // a service in progress
    const item = (k: string, qty = 1, dinerId: string | null = null) => { const d = all.find(x => x.id === key[k])!; return { dishId: d.id, size: d.sizes[0]?.name ?? null, qty, note: '', dinerId } }
    const sit = async (t: string, names: string[], agoMin: number) => {
      const v = await openVisit(c, rid, t, names.length)
      const ds: string[] = []; for (const n of names) ds.push((await addDiner(c, v, n)).did)
      await c.db.run('UPDATE visits SET opened=? WHERE id=?', now - agoMin * 60000, v.id)
      return { v, ds }
    }
    const order = async (vid: string, list: ReturnType<typeof item>[], agoMin: number, state: 'placed' | 'cooking' | 'served') => {
      const { oid } = await placeOrder(c, r, vid, list, state !== 'placed'), back = agoMin * 60000
      await c.db.run('UPDATE orders SET created=created-?, accepted=accepted-?, due=due-? WHERE id=?', back, back, back, oid)
      if (state === 'served') await c.db.run("UPDATE items SET status='served',ready=? WHERE oid=?", now - 60000, oid)
    }
    const a = await sit('t1', ['Dev', 'Isha', 'Omar'], 48); await order(a.v.id, [item('biryani', 2, a.ds[0]), item('naan', 3, a.ds[1]), item('lassi', 2, a.ds[2])], 40, 'served')
    await c.db.run("UPDATE diners SET phone='0000000200' WHERE id=?", a.ds[0])
    const b = await sit('t4', ['Kabir', 'Noor'], 22); await order(b.v.id, [item('kebab', 1, b.ds[0]), item('dal', 1, b.ds[1]), item('roti', 4, b.ds[1])], 13, 'cooking')
    const e = await sit('t7', ['Farah', 'Arjun', 'Leena', 'Vik', 'Zoya', 'Sam'], 31); await order(e.v.id, [item('tikka', 2, e.ds[0]), item('makhani', 3, e.ds[2]), item('naan', 6, e.ds[1]), item('anaar', 4, e.ds[3])], 3, 'cooking')
    const f = await sit('t8', ['Priya', 'Hamza'], 5); await order(f.v.id, [item('chaat', 2, f.ds[0]), item('chai', 2, f.ds[1])], 1, 'placed')
    const g = await sit('t10', ['Tara', 'Neil'], 63); await order(g.v.id, [item('makhani', 1, g.ds[0]), item('naan', 2, g.ds[1]), item('jamun', 1, g.ds[1])], 50, 'served')
    await c.db.run("INSERT INTO calls(id,rid,vid,tid,kind,created) VALUES(?,?,?,?,'bill',?)", id(), rid, g.v.id, 't10', now - 70000)
    const h = await sit('t3', ['Yusuf', 'Ana'], 35); await order(h.v.id, [item('shorba', 2, h.ds[0]), item('biryani', 1, h.ds[1])], 28, 'served')
    await c.db.run("INSERT INTO calls(id,rid,vid,tid,kind,created) VALUES(?,?,?,?,'water',?)", id(), rid, h.v.id, 't3', now - 25000)
    const book = (t: string, name: string, party: number, inMin: number, note = '') => rows.push(["INSERT INTO bookings(id,rid,code,tid,name,phone,party,starts,ends,status,note) VALUES(?,?,?,?,?,?,?,?,?,'booked',?)", id(), rid, token().slice(0, 8), t, name, '000 000 0000', party, now + inMin * 60000, now + (inMin + 90) * 60000, note])
    book('t6', 'Rehan', 4, 35, 'Birthday, please add candles'); book('t12', 'Maya', 3, 60); book('t9', 'Joseph', 2, 150)
    book('t7', 'Lakshmi', 8, (zonedToUtc(addDays(local, 1), '20:00', settings.tz) - now) / MIN, 'Office dinner')
    for (const [name, party, ago] of [['Anita', 2, 14], ['Faisal', 4, 9], ['Grace', 3, 2]] as const) rows.push(["INSERT INTO queue(id,rid,code,name,phone,party,status,created) VALUES(?,?,?,?,'',?,'waiting',?)", id(), rid, token().slice(0, 16), name, party, now - ago * 60000])
    // Takeaway orders at each stage. Guests are made up and have no phone number.
    const away = async (name: string, list: ReturnType<typeof item>[], inMin: number, state: 'placed' | 'cooking' | 'ready' | 'gone', agoMin: number, to: [string, string, number] | null = null) => {
      const vid = id()
      await c.db.run("INSERT INTO visits(id,rid,tids,guests,opened) VALUES(?,?,'[]',0,?)", vid, rid, now - agoMin * MIN)
      await c.db.run('INSERT INTO takeaway(vid,rid,code,name,phone,pickup,asap,delivery,address,area,fee,driver,gone) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', vid, rid, token().slice(0, 16), name, to ? '000 000 0000' : '', now + inMin * MIN, inMin < 60 ? 1 : 0, to ? 1 : 0, to?.[0] ?? '', to?.[1] ?? '', to?.[2] ?? 0, state === 'gone' ? team.find(u => u.role === 'driver')!.id : null, state === 'gone' ? now - 6 * MIN : null)
      const { oid } = await placeOrder(c, r, vid, list, false); await c.db.run('UPDATE orders SET created=? WHERE id=?', now - agoMin * MIN, oid)
      if (state !== 'placed') await acceptOrder(c, r, oid)
      if (state === 'ready' || state === 'gone') await c.db.run("UPDATE items SET status='ready',ready=? WHERE oid=?", now - MIN, oid)
    }
    await away('Bilal', [item('biryani', 2), item('kulfi', 2)], 4, 'ready', 22); await away('Hana', [item('makhani', 1), item('roti', 3)], 14, 'cooking', 9)
    await away('George', [item('kebab', 2), item('naan', 4), item('lassi', 2)], 25, 'placed', 1); await away('Mina', [item('dal', 2), item('naan', 4)], 130, 'cooking', 30)
    await away('Leo', [item('biryani', 1), item('tikka', 1), item('lassi', 2)], 18, 'ready', 26, ['7 Copper Street, second floor', 'Old town', 4000]); await away('Amira', [item('dal', 2), item('naan', 5), item('jamun', 2)], 9, 'gone', 38, ['21 Mill Walk', 'Riverside', 7000])
    // Ingredients come last, so the orders above have not used any of them yet.
    const shelf = Object.fromEntries(Object.keys(SHELF).map(k => [k, id()])), week = now - 2 * 86400e3
    for (const [k, [name, unit, have, low, cost]] of Object.entries(SHELF)) rows.push(['INSERT INTO stock(id,rid,name,unit,have,low,cost,warned) VALUES(?,?,?,?,?,?,?,?)', shelf[k], rid, name, unit, have, low, cost * 100, have <= low ? now : null], ["INSERT INTO moves(rid,sid,kind,qty,who,at) VALUES(?,?,'delivery',?,'Chef Imran',?)", rid, shelf[k], have * 2, week], ["INSERT INTO moves(rid,sid,kind,qty,at) VALUES(?,?,'order',?,?)", rid, shelf[k], -Math.round(have * (have <= low ? 2.8 : 0.5 + (name.length % 6) * 0.22)), week + 3600e3])
    for (const [k, sizes] of Object.entries(RECIPES)) for (const [size, l] of Object.entries(sizes)) for (const [s, qty] of l) rows.push(['INSERT INTO recipes(rid,dish,size,sid,qty) VALUES(?,?,?,?,?)', rid, key[k], size, shelf[s], qty])
    rows.push(['UPDATE dishes SET costs=? WHERE id=?', '{"":2400}', key.jamun])
    await c.db.batch(rows)
    return rid
  })
}
