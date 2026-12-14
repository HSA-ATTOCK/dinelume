import type { Hono } from 'hono'
import { z } from 'zod'
import type { Dish, ProfitRow, Recipe, RecipeLine, Restaurant, Stock } from '../shared/types.ts'
import { Fail, id, type Ctx, type Row } from './core.ts'
import { body, int, key, str, type C, type Env } from './input.ts'
import { lowStock } from './letters.ts'
import { notify } from './mail.ts'
import type { Stmt } from './db.ts'
import type { Tools } from './owner.ts'

const DAY = 86400e3
// ---- what orders do to the shelves. These run inside the order's own transaction.
/** Takes the ingredients of an accepted order off the shelves. Says whether that changed which dishes are sold out. */
export async function takeStock(c: Ctx, rid: string, oid: string): Promise<boolean> {
  const need = await c.db.all("SELECT i.id item,x.sid,x.qty*i.qty n FROM items i JOIN recipes x ON x.dish=i.dish AND x.size=COALESCE(i.size,'') WHERE i.oid=? AND i.status!='cancelled'", oid)
  if (!need.length) return false
  const sum = new Map<string, number>(), now = Date.now(); for (const x of need) sum.set(x.sid, (sum.get(x.sid) ?? 0) + Number(x.n))
  await c.db.batch([
    ...need.map((x): Stmt => ["INSERT INTO moves(rid,sid,kind,qty,item,at) VALUES(?,?,'order',?,?,?)", rid, x.sid, -Number(x.n), x.item, now]),
    ...[...sum].map(([sid, n]): Stmt => ['UPDATE stock SET have=have-? WHERE id=?', n, sid]),
  ])
  return checkDishes(c, rid)
}
/** Puts back what a cancelled dish had taken. */
export async function returnStock(c: Ctx, rid: string, item: string): Promise<boolean> {
  const took = await c.db.all("SELECT sid,-qty n FROM moves WHERE item=? AND kind='order'", item)
  if (!took.length) return false
  await c.db.batch(took.flatMap((x): Stmt[] => [["INSERT INTO moves(rid,sid,kind,qty,item,at) VALUES(?,?,'back',?,?,?)", rid, x.sid, x.n, item, Date.now()], ['UPDATE stock SET have=have+? WHERE id=?', x.n, x.sid]]))
  return checkDishes(c, rid)
}
/** Marks dishes sold out when an ingredient cannot make one more, and back on when it can again. Dishes that staff switched off by hand stay off. */
export async function checkDishes(c: Ctx, rid: string): Promise<boolean> {
  const rows = await c.db.all('SELECT x.dish,x.size,x.qty,s.have,d.sold_out,d.auto_out,d.data FROM recipes x JOIN stock s ON s.id=x.sid JOIN dishes d ON d.id=x.dish WHERE x.rid=?', rid)
  const byDish = new Map<string, Row[]>(); for (const x of rows) byDish.set(x.dish, [...byDish.get(x.dish) ?? [], x])
  const out: Stmt[] = []
  for (const [dish, l] of byDish) {
    const sizes = (JSON.parse(l[0].data) as Dish).sizes.map(z => z.name), can = (sizes.length ? sizes : ['']).some(z => l.filter(x => x.size === z).every(x => x.have >= x.qty))
    if (!can && !l[0].sold_out) out.push(['UPDATE dishes SET sold_out=1,auto_out=1 WHERE id=?', dish])
    if (can && l[0].auto_out) out.push(['UPDATE dishes SET sold_out=0,auto_out=0 WHERE id=?', dish])
  }
  await c.db.batch([...out, ['UPDATE stock SET warned=NULL WHERE rid=? AND have>low AND warned IS NOT NULL', rid]])
  return out.length > 0
}
/** Emails the owner once for each ingredient that has just run low. Call it after the transaction. */
export const warnLow = (c: Ctx, r: Restaurant) => notify(c, async () => {
  const low = await c.db.all('UPDATE stock SET warned=? WHERE rid=? AND low>0 AND have<=low AND warned IS NULL RETURNING name,unit,have', Date.now(), r.id)
  return [low.length > 0 && await lowStock(c, r, low)]
})

// ---- costs
const costOf = (lines: RecipeLine[] | undefined, stock: Map<string, number>) => lines?.length ? Math.round(lines.reduce((n, l) => n + l.qty * (stock.get(l.sid) ?? 0) / 1000, 0)) : null
export async function recipesOf(c: Ctx, rid: string): Promise<Recipe[]> {
  const [lines, costs] = await Promise.all([c.db.all('SELECT dish,size,sid,qty FROM recipes WHERE rid=?', rid), c.db.all('SELECT id,costs FROM dishes WHERE rid=?', rid)])
  return costs.map(d => ({ dishId: d.id, costs: d.costs ? JSON.parse(d.costs) : {}, lines: lines.filter(l => l.dish === d.id).reduce<Recipe['lines']>((o, l) => ({ ...o, [l.size]: [...o[l.size] ?? [], { sid: l.sid, qty: l.qty }] }), {}) }))
}

export function stockRoutes(st: Hono<Env>, { ctx, boss, active, cooks, done }: Tools) {
  const { db } = ctx
  const after = async (c: C, out: boolean) => { if (out) await done(c, null, 'menu'); else await done(c); warnLow(ctx, c.get('r')); return c.json({ ok: true }) }
  const own = async (c: C, sid: string) => { const s = await db.get('SELECT * FROM stock WHERE id=? AND rid=?', sid, c.get('rid')); if (!s) throw new Fail(404, 'That ingredient is no longer on your list.'); return s }

  st.get('/stock', cooks, async c => {
    const rid = c.get('rid'), prices = ['owner', 'manager'].includes(c.get('user').role)
    const [list, used, recipes] = await Promise.all([
      db.all('SELECT * FROM stock WHERE rid=? ORDER BY lower(name),seq', rid), db.all("SELECT sid,-SUM(qty) n FROM moves WHERE rid=? AND kind IN('order','back') AND at>? GROUP BY sid", rid, Date.now() - 7 * DAY), recipesOf(ctx, rid)])
    return c.json({ stock: list.map((s): Stock => ({ id: s.id, name: s.name, unit: s.unit, have: s.have, low: s.low, cost: prices ? s.cost : null, used: Math.max(0, Number(used.find(u => u.sid === s.id)?.n ?? 0)) })), recipes: prices ? recipes : recipes.map(x => ({ ...x, costs: {} })) })
  })
  const amount = int(0, 1e9)
  st.post('/stock', boss, async c => {
    const b = await body(c, z.object({ id: key.optional(), name: str(40, 1), unit: z.enum(['kg', 'l', 'piece']), have: amount.optional(), low: amount, cost: amount })), rid = c.get('rid'), now = Date.now()
    const out = await db.tx(async () => {
      if (await db.get('SELECT 1 FROM stock WHERE rid=? AND lower(name)=lower(?) AND id!=?', rid, b.name, b.id ?? '')) throw new Fail(409, `${b.name} is already on your list.`)
      if (b.id) { await own(c, b.id); await db.run('UPDATE stock SET name=?,unit=?,low=?,cost=? WHERE id=?', b.name, b.unit, b.low, b.cost, b.id) }
      else {
        if (Number((await db.get('SELECT COUNT(*) n FROM stock WHERE rid=?', rid))!.n) >= 500) throw new Fail(409, 'You can keep up to 500 ingredients.')
        const sid = id()
        await db.batch([['INSERT INTO stock(id,rid,name,unit,have,low,cost) VALUES(?,?,?,?,?,?,?)', sid, rid, b.name, b.unit, b.have ?? 0, b.low, b.cost], ["INSERT INTO moves(rid,sid,kind,qty,who,at) VALUES(?,?,'count',?,?,?)", rid, sid, b.have ?? 0, c.get('user').name, now]])
      }
      return checkDishes(ctx, rid)
    })
    return after(c, out)
  })
  /** A delivery adds, waste takes away, and a count says how much there really is. */
  st.post('/stock/:id/move', active, cooks, async c => {
    const b = await body(c, z.object({ kind: z.enum(['delivery', 'waste', 'count']), qty: amount, cost: amount.optional() })), rid = c.get('rid')
    const out = await db.tx(async () => {
      const s = await own(c, c.req.param('id')!), by = b.kind === 'delivery' ? b.qty : b.kind === 'waste' ? -b.qty : b.qty - s.have, priced = b.kind === 'delivery' && b.cost !== undefined && ['owner', 'manager'].includes(c.get('user').role)
      await db.batch([['INSERT INTO moves(rid,sid,kind,qty,who,at) VALUES(?,?,?,?,?,?)', rid, s.id, b.kind, by, c.get('user').name, Date.now()], ['UPDATE stock SET have=have+?,cost=? WHERE id=?', by, priced ? b.cost! : s.cost, s.id]])
      return checkDishes(ctx, rid)
    })
    return after(c, out)
  })
  st.get('/stock/:id/moves', cooks, async c => {
    await own(c, c.req.param('id')!)
    return c.json(await db.all("SELECT kind,qty,who,at FROM moves WHERE sid=? AND kind IN('delivery','waste','count') ORDER BY seq DESC LIMIT 30", c.req.param('id')!))
  })
  st.post('/stock/:id/delete', boss, async c => {
    const out = await db.tx(async () => { await own(c, c.req.param('id')!); await db.run('DELETE FROM stock WHERE id=?', c.req.param('id')!); await freeUnlisted(c.get('rid')); return checkDishes(ctx, c.get('rid')) })
    await done(c, null, 'menu')
    return after(c, out)
  })
  /** A dish without a recipe can no longer be switched off by its ingredients. */
  const freeUnlisted = (rid: string) => db.run('UPDATE dishes SET sold_out=0,auto_out=0 WHERE rid=? AND auto_out=1 AND NOT EXISTS(SELECT 1 FROM recipes WHERE dish=dishes.id)', rid)
  st.post('/recipe/:dish', boss, async c => {
    const b = await body(c, z.object({ lines: z.record(str(20), z.array(z.object({ sid: key, qty: int(1, 1e8) })).max(40)), costs: z.record(str(20), amount) })), rid = c.get('rid'), dish = c.req.param('dish')!
    const out = await db.tx(async () => {
      if (!await db.get('SELECT 1 FROM dishes WHERE id=? AND rid=?', dish, rid)) throw new Fail(404, 'That dish is no longer on the menu.')
      const known = new Set((await db.all('SELECT id FROM stock WHERE rid=?', rid)).map(s => s.id as string)), all = Object.entries(b.lines).flatMap(([size, l]) => l.map(x => ({ size, ...x })))
      if (all.some(x => !known.has(x.sid))) throw new Fail(404, 'That ingredient is no longer on your list.')
      if (new Set(all.map(x => `${x.size}/${x.sid}`)).size < all.length) throw new Fail(400, 'An ingredient is listed twice. Put it on one line.')
      await db.batch([['DELETE FROM recipes WHERE dish=?', dish], ...all.map((x): Stmt => ['INSERT INTO recipes(rid,dish,size,sid,qty) VALUES(?,?,?,?,?)', rid, dish, x.size, x.sid, x.qty]), ['UPDATE dishes SET costs=? WHERE id=?', JSON.stringify(b.costs), dish]])
      await freeUnlisted(rid)
      return checkDishes(ctx, rid)
    })
    await done(c, null, 'menu')
    return after(c, out)
  })

  /** What each dish brought in and what its ingredients cost, at today's ingredient prices. Tax and tips are left out. */
  st.get('/profit', boss, async c => {
    const rid = c.get('rid'), days = [7, 30, 90].find(d => String(d) === c.req.query('days')) ?? 30
    const [sold, dishes, recipes, stock] = await Promise.all([
      db.all("SELECT i.dish,COALESCE(i.size,'') size,SUM(i.qty) qty,SUM(ROUND(i.qty*i.price*(100-v.discount)/100.0)) sales FROM items i JOIN orders o ON o.id=i.oid JOIN visits v ON v.id=o.vid WHERE o.rid=? AND o.status='accepted' AND i.status!='cancelled' AND o.created>=? GROUP BY i.dish,COALESCE(i.size,'')", rid, Date.now() - days * DAY),
      db.all('SELECT id,data FROM dishes WHERE rid=? ORDER BY sort,seq', rid), recipesOf(ctx, rid), db.all('SELECT id,cost FROM stock WHERE rid=?', rid)])
    const prices = new Map(stock.map(s => [s.id as string, s.cost as number]))
    return c.json({ days, rows: dishes.flatMap((d): ProfitRow[] => {
      const x = JSON.parse(d.data) as Dish, r = recipes.find(y => y.dishId === d.id)!
      return (x.sizes.length ? x.sizes : [{ name: '', price: x.price }]).map(z => { const s = sold.find(y => y.dish === d.id && y.size === z.name); return { dishId: d.id, name: x.name, size: z.name || null, price: z.price, cost: costOf(r.lines[z.name], prices) ?? r.costs[z.name] ?? null, qty: Number(s?.qty ?? 0), sales: Number(s?.sales ?? 0) } })
    }) })
  })
}
