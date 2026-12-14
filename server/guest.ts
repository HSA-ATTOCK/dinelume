import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import { z } from 'zod'
import type { GuestState } from '../shared/types.ts'
import { happyAt } from '../shared/hours.ts'
import { shareOf, splitEven } from '../shared/money.ts'
import { blockedReason, Fail, id, sha, toRestaurant } from './core.ts'
import { birthday, body, email, int, key, maybeEmail, method, num, phone, qty, str, type C, type Env } from './input.ts'
import * as S from './service.ts'
import { QUIZ } from './quiz.ts'
import { notify } from './mail.ts'
import { badReview, receipt } from './letters.ts'
import { cardCode, cardOf } from './cards.ts'
import { newCard } from './loyalty.ts'
import { alertOrder, alertTable } from './push.ts'
import { askWaiter } from './waiter.ts'
import { warnLow } from './stock.ts'
import { pub, type Kit } from './app.ts'

export function guestRoutes(app: Hono<Env>, { ctx, ip, cookie, stream }: Kit) {
  const { db, live, limit } = ctx
  const g = new Hono<Env>()
  const tableByQr = async (qr: string) => { const t = await db.get('SELECT * FROM tables WHERE qr=? AND live=1', qr); if (!t) throw new Fail(404, 'This table code is not active. Ask a waiter for help.'); return t }
  const dinerOf = async (c: C) => { const t = getCookie(c, 'guest'); return t ? await db.get('SELECT * FROM diners WHERE hash=?', sha(t)) : undefined }

  app.get('/api/table/:qr', async c => {
    const t = await tableByQr(c.req.param('qr')), r = toRestaurant(await S.restaurantRow(ctx, t.rid)), v = await S.visitAt(ctx, t.rid, t.id), d = await dinerOf(c)
    const diners = v ? await db.all('SELECT name,color FROM diners WHERE vid=? ORDER BY created,seq', v.id) : []
    return c.json({ restaurant: pub(ctx, r), label: t.label, seats: t.seats, blocked: !!blockedReason(r), joined: !!v && d?.vid === v.id, diners })
  })
  app.post('/api/table/:qr/join', async c => {
    await limit.check('join:' + ip(c), 80, 600e3)
    const t = await tableByQr(c.req.param('qr')), r = toRestaurant(await S.restaurantRow(ctx, t.rid)); S.assertActive(r)
    const b = await body(c, z.object({ name: str(24, 1) }))
    const { tok, vid } = await db.tx(async () => {
      const v = await S.visitAt(ctx, t.rid, t.id) ?? await S.openVisit(ctx, t.rid, t.id, 1)
      return { tok: (await S.addDiner(ctx, v, b.name)).tok, vid: v.id as string }
    })
    await S.bump(ctx, t.rid, vid)
    cookie(c, 'guest', tok, 1)
    return c.json({ ok: true })
  })

  g.use('*', async (c, next) => {
    const d = await dinerOf(c); if (!d) throw new Fail(401, 'Scan the code on your table to start.')
    const v = (await db.get('SELECT * FROM visits WHERE id=?', d.vid))!, row = await S.restaurantRow(ctx, v.rid), r = toRestaurant(row)
    if (c.req.method !== 'GET' && !c.req.path.endsWith('/review') && !c.req.path.endsWith('/receipt')) {
      if (v.closed) throw new Fail(409, 'This table has been closed. Scan the code again to start a new order.')
      S.assertActive(r)
    }
    c.set('diner', d); c.set('visit', v); c.set('row', row); c.set('r', r)
    await next()
  })
  const changed = async (c: C, kind = 'state') => { await S.bump(ctx, c.get('r').id, c.get('visit').id, kind); return c.json({ ok: true }) }
  const cartChanged = async (c: C) => { await live.emit('v:' + c.get('visit').id, 'state'); return c.json({ ok: true }) }

  g.get('/live', async c => stream(c, ['v:' + c.get('visit').id, 'r:' + c.get('r').id], ['menu']))
  g.get('/menu', async c => c.json(await S.menuOf(ctx, c.get('r').id)))
  g.get('/state', async c => {
    const r = c.get('r'), v = c.get('visit'), d = c.get('diner'), plan = S.planOf(c.get('row')), s = r.settings
    const [visit, member, prize, cart, calls, review] = await Promise.all([
      S.fullVisit(ctx, r, v), d.phone && db.get(`SELECT ${S.balance(r)} n,birthday,treated FROM members WHERE rid=? AND phone=?`, r.id, d.phone),
      s.rewardDishId ? db.get('SELECT * FROM dishes WHERE id=? AND rid=?', s.rewardDishId, r.id) : undefined,
      S.cartOf(ctx, r, v.id), S.callsOf(ctx, r.id, v.id), db.get('SELECT 1 FROM reviews WHERE did=?', d.id),
    ])
    const points = d.phone ? Number(member?.n ?? 0) : null
    const out: GuestState = {
      restaurant: pub(ctx, r), wifi: s.wifiName ? { name: s.wifiName, pass: s.wifiPass } : null, me: visit.diners.find(x => x.id === d.id)!, open: !v.closed, visit,
      tableLabel: visit.tableIds.map(t => plan.tables.find(x => x.id === t)?.label ?? '?').join(' + '),
      ...happyAt(s, Date.now()), cart, calls, reviewed: !!review, now: Date.now(),
      rewards: { mode: s.rewardMode, threshold: S.rewardCost(r), dishName: prize ? S.toDish(prize).name : null, points, phone: d.phone ? '•••' + d.phone.slice(-3) : null, redeemable: !!prize && !prize.sold_out && points != null && points >= S.rewardCost(r) },
      birthday: s.birthdayOn ? { pct: s.birthdayPct, known: !!(member && member.birthday), on: !!member && S.canTreat(r, member, Date.now()) } : null,
    }
    return c.json(out)
  })

  g.post('/cart', async c => {
    const b = await body(c, z.object({ dishId: key, size: str(20).nullable(), qty, note: str(140).default(''), deal: z.boolean().default(false) }))
    const rid = c.get('r').id, v = c.get('visit'), me = c.get('diner').id, d = await S.dishOf(ctx, rid, b.dishId); S.priceOf(d, b.size)
    if (d.soldOut) throw new Fail(409, `${d.name} is sold out.`)
    if (b.deal && !(await S.menuOf(ctx, rid)).dishes.some(x => x.dealDishId === d.id && x.dealPrice != null)) throw new Fail(409, 'That deal has ended.')
    await db.tx(async () => {
      const same = b.deal ? undefined : await db.get('SELECT id FROM cart WHERE vid=? AND did=? AND dish=? AND size IS NOT DISTINCT FROM ? AND note=? AND deal=0', v.id, me, d.id, b.size, b.note)
      if (same) return await db.run('UPDATE cart SET qty=LEAST(50,qty+?) WHERE id=?', b.qty, same.id)
      if (Number((await db.get('SELECT COUNT(*) n FROM cart WHERE vid=?', v.id))!.n) >= 80) throw new Fail(409, 'Place this order first, then add more.')
      return await db.run('INSERT INTO cart(id,vid,did,dish,size,deal,qty,note) VALUES(?,?,?,?,?,?,?,?)', id(), v.id, me, d.id, b.size, b.deal ? 1 : 0, b.deal ? 1 : b.qty, b.note)
    })
    return await cartChanged(c)
  })
  g.post('/cart/:id', async c => {
    const b = await body(c, z.object({ qty: int(0, 50) })), v = c.get('visit')
    if (b.qty) await db.run('UPDATE cart SET qty=CASE WHEN deal=1 THEN 1 ELSE ? END WHERE id=? AND vid=?', b.qty, c.req.param('id'), v.id)
    else await db.run('DELETE FROM cart WHERE id=? AND vid=?', c.req.param('id'), v.id)
    return await cartChanged(c)
  })
  g.post('/order', async c => {
    const r = c.get('r'), v = c.get('visit')
    await limit.check('order:' + v.id, 20, 600e3)
    const { out, oid } = await db.tx(async () => {
      const p = await S.placeOrder(ctx, r, v.id, await S.cartOf(ctx, r, v.id), r.settings.autoAccept)
      await db.run('DELETE FROM cart WHERE vid=?', v.id)
      return p
    })
    if (out) await S.bump(ctx, r.id, null, 'menu')
    if (r.settings.autoAccept) warnLow(ctx, r)
    alertOrder(ctx, c.get('row'), oid, r.settings.autoAccept ? 'cook' : 'new')
    return await changed(c, 'order')
  })
  g.post('/call', async c => {
    const b = await body(c, z.object({ kind: z.enum(['waiter', 'water', 'napkins', 'bill']) })), v = c.get('visit')
    await limit.check('call:' + v.id, 15, 600e3)
    const fresh = await db.run('INSERT INTO calls(id,rid,vid,tid,kind,created) SELECT ?,?,?,?,?,?::bigint WHERE NOT EXISTS(SELECT 1 FROM calls WHERE vid=? AND kind=? AND done IS NULL)', id(), c.get('r').id, v.id, JSON.parse(v.tids)[0], b.kind, Date.now(), v.id, b.kind)
    if (fresh) alertTable(ctx, c.get('row'), v.id, b.kind)
    return await changed(c, 'call')
  })
  g.post('/call/cancel', async c => { await db.run('UPDATE calls SET done=? WHERE vid=? AND done IS NULL', Date.now(), c.get('visit').id); return await changed(c) })

  g.post('/pay', async c => {
    const b = await body(c, z.object({ mode: z.enum(['full', 'equal', 'mine']), tipPct: num(0, 50), method, code: cardCode.optional() })), r = c.get('r'), v = c.get('visit'), d = c.get('diner')
    if (b.method === 'gift') await limit.check('card:' + ip(c), 15, 600e3)
    await db.tx(async () => {
      const f = await S.fullVisit(ctx, r, await S.getVisit(ctx, r.id, v.id))
      if (f.orders.some(o => o.status === 'placed')) throw new Fail(409, 'An order is still waiting for staff. Pay once it is accepted.')
      if (f.payments.some(p => p.dinerId === d.id && p.status === 'pending')) throw new Fail(409, 'You already asked to pay. A waiter is on the way.')
      if (!f.bill.remaining) throw new Fail(409, f.bill.total ? 'The bill is already covered.' : 'There is nothing to pay yet.')
      const mine = f.orders.filter(o => o.status === 'accepted').flatMap(o => o.items).filter(i => i.dinerId === d.id && i.status !== 'cancelled').reduce((s, i) => s + i.price * i.qty, 0)
      const want = b.mode === 'full' ? f.bill.remaining : b.mode === 'mine' ? shareOf(mine, f.bill.subtotal, f.bill.total) : splitEven(f.bill.total, f.diners.length)[f.diners.findIndex(x => x.id === d.id)]
      // A gift card pays as far as it reaches. It is only charged once staff confirm.
      const g = b.method === 'gift' ? await cardOf(ctx, r, 'code', b.code ?? '') : null, amount = Math.min(want, f.bill.remaining, g?.rest ?? Infinity)
      if (amount <= 0) throw new Fail(409, 'You have no dishes of your own on this bill. Choose another way to split.')
      await db.run("INSERT INTO payments(id,rid,vid,did,amount,tip,method,status,created,card) VALUES(?,?,?,?,?,?,?,'pending',?,?)", id(), r.id, v.id, d.id, amount, Math.min(Math.round((amount * b.tipPct) / 100), g ? g.rest - amount : Infinity), b.method, Date.now(), g?.id ?? null)
    })
    alertTable(ctx, c.get('row'), v.id, 'pay')
    return await changed(c, 'pay')
  })
  g.post('/pay/cancel', async c => { await db.run("UPDATE payments SET status='cancelled' WHERE vid=? AND did=? AND status='pending'", c.get('visit').id, c.get('diner').id); return await changed(c) })

  g.post('/member', async c => {
    await limit.check('member:' + ip(c), 20, 3600e3)
    const b = await body(c, z.object({ phone }))
    // Only somebody who is new gets the card here. A number that is known already could belong to anybody.
    const card = await newCard(ctx, c.get('r').id, { phone: b.phone, name: c.get('diner').name })
    await db.run('UPDATE diners SET phone=? WHERE id=?', b.phone, c.get('diner').id)
    await S.bump(ctx, c.get('r').id, c.get('visit').id)
    return c.json({ card })
  })
  /** A birthday can be given once. Only the restaurant can change it later, so nobody moves theirs to today. */
  g.post('/birthday', async c => {
    await limit.check('member:' + ip(c), 20, 3600e3)
    const b = await body(c, z.object({ phone, birthday, email: maybeEmail })), r = c.get('r'), d = c.get('diner')
    if (!r.settings.birthdayOn) throw new Fail(409, 'There is no birthday offer right now.')
    await db.tx(async () => {
      await db.run('INSERT INTO members(rid,phone,name) VALUES(?,?,?) ON CONFLICT DO NOTHING', r.id, b.phone, d.name)
      await db.run('UPDATE members SET birthday=COALESCE(birthday,?),email=COALESCE(email,?) WHERE rid=? AND phone=?', b.birthday, b.email || null, r.id, b.phone)
      await db.run('UPDATE diners SET phone=? WHERE id=?', b.phone, d.id)
    })
    return await changed(c)
  })
  g.post('/redeem', async c => {
    const r = c.get('r'), d = c.get('diner'), v = c.get('visit'), need = S.rewardCost(r), col = S.balance(r)
    const { oid } = await db.tx(async () => {
      if (!r.settings.rewardDishId || !d.phone) throw new Fail(409, 'No reward is available yet.')
      if (!await db.run(`UPDATE members SET ${col}=${col}-? WHERE rid=? AND phone=? AND ${col}>=?`, need, r.id, d.phone, need)) throw new Fail(409, r.settings.rewardMode === 'visits' ? 'You need more visits for this reward.' : 'You need more points for this reward.')
      const dish = await S.dishOf(ctx, r.id, r.settings.rewardDishId)
      // Staff always approve rewards, because a phone number alone does not prove who is asking.
      return S.placeOrder(ctx, r, v.id, [{ dishId: dish.id, size: dish.sizes[0]?.name ?? null, qty: 1, note: `Reward for member ending ${d.phone.slice(-3)}`, dinerId: d.id, price: 0, reward: true }], false)
    })
    alertOrder(ctx, c.get('row'), oid, 'new')
    return await changed(c, 'order')
  })

  /** Asks the AI waiter. One phone cannot use up the whole restaurant's questions. */
  g.post('/ask', async c => {
    await limit.check('ask:' + c.get('diner').id, 25, 3600e3)
    return c.json(await askWaiter(ctx, c, c.get('r'), ip(c)))
  })

  const answered = async (did: string) => Number((await db.get('SELECT COUNT(*) n FROM quiz WHERE did=?', did))!.n)
  g.get('/quiz', async c => {
    const n = await answered(c.get('diner').id)
    return c.json({ total: QUIZ.length, done: n, next: n < QUIZ.length ? { q: QUIZ[n].q, options: QUIZ[n].options } : null })
  })
  g.post('/quiz', async c => {
    const b = await body(c, z.object({ q: int(0, QUIZ.length - 1), choice: int(0, 3) })), did = c.get('diner').id
    if (await answered(did) !== b.q) throw new Fail(409, 'You already answered that one.')
    const ok = QUIZ[b.q].a === b.choice
    if (!await db.run('INSERT INTO quiz(did,q,ok) VALUES(?,?,?) ON CONFLICT DO NOTHING', did, b.q, ok ? 1 : 0)) throw new Fail(409, 'You already answered that one.')
    await live.emit('v:' + c.get('visit').id, 'state')
    return c.json({ ok, answer: QUIZ[b.q].a })
  })
  g.post('/review', async c => {
    const b = await body(c, z.object({ stars: int(1, 5), text: str(500).default('') })), v = c.get('visit')
    if (!await db.get("SELECT 1 FROM orders WHERE vid=? AND status='accepted'", v.id)) throw new Fail(409, 'You can review after your first order.')
    await db.run('INSERT INTO reviews(id,rid,vid,did,stars,text,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(did) DO UPDATE SET stars=excluded.stars,text=excluded.text', id(), c.get('r').id, v.id, c.get('diner').id, b.stars, b.text, Date.now())
    if (b.stars <= 3) notify(ctx, async () => [await badReview(ctx, c.get('r'), c.get('diner').id, b, c.get('diner').name, label(c))])
    return await changed(c)
  })
  const label = (c: C) => { const plan = S.planOf(c.get('row')); return (JSON.parse(c.get('visit').tids) as string[]).map(t => plan.tables.find(x => x.id === t)?.label ?? '?').join(' + ') }
  g.post('/receipt', async c => {
    const b = await body(c, z.object({ email })), r = c.get('r'), v = await S.fullVisit(ctx, r, c.get('visit'))
    if (!ctx.post || r.demo) throw new Fail(409, 'This restaurant cannot send emails yet.')
    if (!v.bill.total) throw new Fail(409, 'There is nothing on the bill yet.')
    await limit.check('receipt:' + c.get('diner').id, 4, 3600e3)
    notify(ctx, async () => [receipt(ctx, c.get('row'), r, v, b.email, label(c))])
    return c.json({ ok: true })
  })
  app.route('/api/guest', g)
}
