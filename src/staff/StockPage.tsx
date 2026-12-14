import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { SMALL, type Dish, type Recipe, type RecipeLine, type Stock, type Unit } from '../../shared/types.ts'
import { digits, money, toMajor, toMinor } from '../../shared/money.ts'
import { api, now } from '../lib/api.ts'
import { Button, Empty, Field, IconButton, Segments, Sheet, Spinner, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
import { clockDay } from './stage.ts'

const UNIT: Record<Unit, string> = { kg: 'kg', l: 'litres', piece: 'pieces' }, ONE: Record<Unit, string> = { kg: 'kg', l: 'litre', piece: 'piece' }
/** Amounts are kept in thousandths, so a gram and a whole kilo are both round numbers. */
export const amount = (n: number, u: Unit) => `${new Intl.NumberFormat('en', { maximumFractionDigits: 3 }).format(n / 1000)} ${Math.abs(n) === 1000 ? ONE[u] : UNIT[u]}`
const thou = (s: string) => Math.round((+s || 0) * 1000), small = (qty: number, u: Unit) => (u === 'piece' ? qty / 1000 : qty), fromSmall = (s: string, u: Unit) => Math.round((+s || 0) * (u === 'piece' ? 1000 : 1))
/** What a list of ingredients costs. One without a price leaves the total open. */
const costOf = (l: RecipeLine[], stock: Stock[]) => Math.round(l.reduce((n, x) => n + (x.qty * (stock.find(s => s.id === x.sid)?.cost ?? 0)) / 1000, 0))
interface Data { stock: Stock[]; recipes: Recipe[] }

export default function StockPage() {
  const { menu, me } = useStaff(), boss = me.role !== 'kitchen', [d, setD] = useState<Data | null>(null), [bad, setBad] = useState(false), [tab, setTab] = useState<'list' | 'recipes'>('list')
  const load = useCallback(() => { api<Data>('/staff/stock').then(x => { setD(x); setBad(false) }, () => setBad(true)) }, [])
  // Orders use ingredients while this page is open.
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load() }, 15000); return () => clearInterval(i) }, [load])
  const [add, setAdd] = useState<Partial<Stock> | null>(null), [at, setAt] = useState<string | null>(null), [dish, setDish] = useState<Dish | null>(null), sel = d?.stock.find(x => x.id === at)
  if (!d) return <Page title="Stock">{bad ? <Empty icon="box" title="Your stock did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner />}</Page>
  const low = d.stock.filter(x => x.have <= x.low)
  return <Page title="Stock" actions={boss && tab === 'list' && <Button kind="main" icon="plus" onClick={() => setAdd({})}>Add an ingredient</Button>}>
    {boss && <Segments label="What to show" value={tab} onChange={setTab} options={[['list', 'Ingredients'], ['recipes', 'Recipes']]} />}
    {tab === 'list' ? !d.stock.length ? <Empty icon="box" title="No ingredients yet" text="Add what you buy, then say how much each dish uses. Every order takes it off the shelf by itself, and a dish sells out when an ingredient is gone.">{boss && <Button kind="main" onClick={() => setAdd({})}>Add an ingredient</Button>}</Empty> : <>
      <p className={low.length ? 'late-text' : 'dim'}>{low.length ? `${low.length === 1 ? '1 ingredient is' : `${low.length} ingredients are`} running low: ${low.map(x => x.name).join(', ')}.` : 'Everything is above its low mark.'}</p>
      <ul className="k-list">{[...d.stock].sort((a, b) => +(b.have <= b.low) - +(a.have <= a.low)).map(x => { const days = x.used > 0 && x.have > 0 ? Math.floor(x.have / (x.used / 7)) : null, isLow = x.have <= x.low
        return <li key={x.id}><button type="button" onClick={() => setAt(x.id)}><span className="grow"><b>{x.name}</b><small className="dim">{x.have <= 0 ? 'Nothing left' : days === null ? 'Not used in the last 7 days' : days < 1 ? 'Runs out today' : `Lasts about ${days} more ${days === 1 ? 'day' : 'days'}`}</small></span><span className="k-have"><b className={`num ${isLow ? 'late-text' : ''}`}>{amount(x.have, x.unit)}</b><small className="dim">{isLow ? 'Low' : `Low at ${amount(x.low, x.unit)}`}</small></span></button></li> })}</ul></>
      : <Recipes d={d} onPick={setDish} />}
    <Sheet open={!!add} onClose={() => setAdd(null)} title={add?.id ? `Change ${add.name}` : 'New ingredient'}>{add && <Edit x={add} onDone={() => { setAdd(null); load() }} />}</Sheet>
    <Sheet open={!!sel} onClose={() => setAt(null)} title={sel?.name ?? ''}>{sel && <Shelf key={sel.id} x={sel} boss={boss} onDone={load} onEdit={() => { setAt(null); setAdd(sel) }} onGone={() => { setAt(null); load() }} uses={menu.dishes.filter(m => d.recipes.some(r => r.dishId === m.id && Object.values(r.lines).some(l => l.some(y => y.sid === sel.id)))).map(m => m.name)} />}</Sheet>
    <Sheet open={!!dish} onClose={() => setDish(null)} title={dish?.name ?? ''} wide>{dish && <RecipeForm key={dish.id} dish={dish} stock={d.stock} recipe={d.recipes.find(r => r.dishId === dish.id)} onDone={() => { setDish(null); load() }} />}</Sheet>
  </Page>
}

function Edit({ x, onDone }: { x: Partial<Stock>; onDone: () => void }) {
  const { s } = useStaff(), cur = s.restaurant.currency, { act, busy } = useAct(), [f, setF] = useState({ name: x.name ?? '', unit: x.unit ?? 'kg' as Unit, have: '', low: x.low ? String(x.low / 1000) : '', cost: x.cost ? String(toMajor(x.cost, cur)) : '' })
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  return <form className="fields" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/staff/stock', { id: x.id, name: f.name, unit: f.unit, have: x.id ? undefined : thou(f.have), low: thou(f.low), cost: toMinor(+f.cost || 0, cur) }), 'Ingredient saved')) onDone() }}>
    <Field label="Name"><input required maxLength={40} value={f.name} onChange={on('name')} placeholder="Basmati rice" /></Field>
    <div className="field"><span>Measured in</span><Segments label="Measured in" value={f.unit} onChange={unit => setF({ ...f, unit })} options={[['kg', 'Kilos'], ['l', 'Litres'], ['piece', 'Pieces']]} /></div>
    <div className="fields two">{!x.id && <Field label={`You have now (${UNIT[f.unit]})`}><input type="number" inputMode="decimal" required min={0} step={0.001} value={f.have} onChange={on('have')} /></Field>}<Field label={`Warn me at (${UNIT[f.unit]})`} hint="You get an email when it drops this low"><input type="number" inputMode="decimal" min={0} step={0.001} value={f.low} onChange={on('low')} /></Field><Field label={`You pay for 1 ${ONE[f.unit]} (${cur})`} hint="Used to work out profit"><input type="number" inputMode="decimal" min={0} step={10 ** -digits(cur)} value={f.cost} onChange={on('cost')} /></Field></div>
    <Button type="submit" kind="main" disabled={busy}>Save ingredient</Button>
  </form>
}

const KIND = { delivery: 'Delivery', waste: 'Waste', count: 'Count' } as const
/** One ingredient: what arrived, what was thrown away, or what is really on the shelf. */
function Shelf({ x, boss, uses, onDone, onEdit, onGone }: { x: Stock; boss: boolean; uses: string[]; onDone: () => void; onEdit: () => void; onGone: () => void }) {
  const { s } = useStaff(), cur = s.restaurant.currency, { act, busy } = useAct(), [kind, setKind] = useState<keyof typeof KIND>('delivery'), [qty, setQty] = useState(''), [cost, setCost] = useState(''), [sure, setSure] = useState(false), [log, setLog] = useState<{ kind: keyof typeof KIND; qty: number; who: string | null; at: number }[]>([])
  const load = useCallback(() => { api('/staff/stock/' + x.id + '/moves').then(setLog, () => {}) }, [x.id]); useEffect(load, [load])
  return <div className="stack" style={{ gap: 22 }}>
    <p>You have <b className="num">{amount(x.have, x.unit)}</b>.{x.cost ? <> One {ONE[x.unit]} costs {money(x.cost, cur)}.</> : boss && ' It has no price yet.'}{uses.length > 0 && <span className="dim"> Used in {uses.join(', ')}.</span>}</p>
    <form className="fields" onSubmit={async e => { e.preventDefault(); if (await act(() => api(`/staff/stock/${x.id}/move`, { kind, qty: thou(qty), cost: kind === 'delivery' && cost ? toMinor(+cost, cur) : undefined }), `${x.name} updated`)) { setQty(''); setCost(''); load(); onDone() } }}>
      <Segments label="What happened" value={kind} onChange={setKind} options={[['delivery', 'It arrived'], ['waste', 'Thrown away'], ['count', 'I counted']]} />
      <div className="fields two"><Field label={`${kind === 'count' ? 'There really is' : 'How much'} (${UNIT[x.unit]})`}><input type="number" inputMode="decimal" required min={0} step={0.001} value={qty} onChange={e => setQty(e.target.value)} /></Field>{boss && kind === 'delivery' && <Field label={`New price for 1 ${ONE[x.unit]}`} hint="Leave empty if it did not change"><input type="number" inputMode="decimal" min={0} step={10 ** -digits(cur)} value={cost} onChange={e => setCost(e.target.value)} /></Field>}</div>
      <Button type="submit" kind="main" disabled={busy}>{kind === 'delivery' ? 'Add to the shelf' : kind === 'waste' ? 'Take off the shelf' : 'Save the count'}</Button>
    </form>
    {log.length > 0 && <section className="stack"><h3>Latest changes</h3><ul className="k-log">{log.slice(0, 8).map((m, i) => <li key={i}><span className="grow">{KIND[m.kind]}<small className="dim">{clockDay(m.at, now(), s.restaurant.settings.tz)}{m.who && `, ${m.who}`}</small></span><b className="num">{m.qty > 0 && '+'}{amount(m.qty, x.unit)}</b></li>)}</ul></section>}
    {boss && <div className="row"><Button className="grow" onClick={onEdit}>Change details</Button>{sure ? <Button kind="danger" disabled={busy} onClick={async () => { if (await act(() => api(`/staff/stock/${x.id}/delete`, {}), `${x.name} deleted`)) onGone() }}>{uses.length ? 'Delete, also from recipes' : 'Delete for good'}</Button> : <Button kind="ghost" onClick={() => setSure(true)}>Delete</Button>}</div>}
  </div>
}

function Recipes({ d, onPick }: { d: Data; onPick: (x: Dish) => void }) {
  const { s, menu } = useStaff(), cur = s.restaurant.currency
  if (!menu.dishes.length) return <Empty icon="book" title="No dishes yet" text="Add your dishes on the Menu page first." />
  const has = (x: Dish) => { const r = d.recipes.find(y => y.dishId === x.id); return (x.sizes.length ? x.sizes.map(z => z.name) : ['']).map(z => { const l = r?.lines[z] ?? []; return l.length ? costOf(l, d.stock) : r?.costs[z] ?? null }) }
  const done = menu.dishes.filter(x => has(x).every(c => c !== null)).length
  return <><p className="dim">{done} of {menu.dishes.length} dishes have a cost. Tap a dish to say what goes into it.</p>
    {menu.categories.map(c => { const list = menu.dishes.filter(x => x.categoryId === c.id); return list.length > 0 && <section key={c.id}><h2>{c.name}</h2><ul className="k-list">{list.map(x => { const costs = has(x), r = d.recipes.find(y => y.dishId === x.id), n = new Set(Object.values(r?.lines ?? {}).flat().map(l => l.sid)).size
      return <li key={x.id}><button type="button" onClick={() => onPick(x)}><span className="grow"><b>{x.name}</b><small className="dim">{n ? `${n} ${n === 1 ? 'ingredient' : 'ingredients'}` : costs.some(y => y !== null) ? 'Cost typed in by hand' : 'No recipe yet'}</small></span><span className="k-have"><b className="num">{costs.every(y => y === null) ? '' : costs.map(y => y === null ? '?' : money(y, cur)).join(' / ')}</b>{costs.some(y => y !== null) && <small className="dim">to make</small>}</span></button></li> })}</ul></section> })}</>
}

function RecipeForm({ dish, stock, recipe, onDone }: { dish: Dish; stock: Stock[]; recipe?: Recipe; onDone: () => void }) {
  const { s } = useStaff(), cur = s.restaurant.currency, { act, busy } = useAct(), sizes = dish.sizes.length ? dish.sizes : [{ name: '', price: dish.price }], [at, setAt] = useState(sizes[0].name)
  const [lines, setL] = useState<Record<string, { sid: string; qty: string }[]>>(() => Object.fromEntries(sizes.map(z => [z.name, (recipe?.lines[z.name] ?? []).map(l => ({ sid: l.sid, qty: String(small(l.qty, stock.find(x => x.id === l.sid)?.unit ?? 'kg')) }))])))
  const [costs, setC] = useState<Record<string, string>>(() => Object.fromEntries(sizes.map(z => [z.name, recipe?.costs[z.name] === undefined ? '' : String(toMajor(recipe.costs[z.name], cur))])))
  const unit = (sid: string) => stock.find(x => x.id === sid)?.unit ?? 'kg', real = (k: string) => lines[k].filter(l => l.sid).map(l => ({ sid: l.sid, qty: fromSmall(l.qty, unit(l.sid)) })), mine = lines[at], up = (l: typeof mine) => setL({ ...lines, [at]: l })
  const price = sizes.find(z => z.name === at)!.price, cost = mine.length ? mine.some(l => l.sid) ? costOf(real(at), stock) : null : costs[at] ? toMinor(+costs[at], cur) : null, free = stock.filter(x => !mine.some(l => l.sid === x.id)), other = sizes.find(z => z.name !== at && lines[z.name].length)
  const save = (e: FormEvent) => { e.preventDefault(); void act(() => api('/staff/recipe/' + dish.id, { lines: Object.fromEntries(sizes.map(z => [z.name, real(z.name)]).filter(([, l]) => l.length)), costs: Object.fromEntries(sizes.filter(z => costs[z.name]).map(z => [z.name, toMinor(+costs[z.name], cur)])) }), 'Recipe saved').then(ok => ok && onDone()) }
  return <form className="fields" onSubmit={save}>
    {sizes.length > 1 && <Segments label="Size" value={at} onChange={setAt} options={sizes.map(z => [z.name, z.name] as const)} />}
    {mine.length > 0 ? <div className="stack"><h3>What goes into one</h3>{mine.map((l, i) => <div key={i} className="k-line"><select aria-label="Ingredient" required value={l.sid} onChange={e => up(mine.map((x, k) => k === i ? { ...x, sid: e.target.value } : x))}><option value="">Choose an ingredient</option>{stock.filter(x => x.id === l.sid || free.includes(x)).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select><label><input type="number" inputMode="decimal" aria-label={`Amount in ${SMALL[unit(l.sid)]}`} required min={unit(l.sid) === 'piece' ? 0.001 : 1} step={unit(l.sid) === 'piece' ? 0.001 : 1} value={l.qty} onChange={e => up(mine.map((x, k) => k === i ? { ...x, qty: e.target.value } : x))} /><span className="dim">{SMALL[unit(l.sid)]}</span></label><IconButton n="trash" label="Remove this ingredient" onClick={() => up(mine.filter((_, k) => k !== i))} /></div>)}</div>
      : <Field label={`It costs about (${cur})`} hint="Type a cost here, or add ingredients below and it is worked out for you"><input type="number" inputMode="decimal" min={0} step={10 ** -digits(cur)} value={costs[at]} onChange={e => setC({ ...costs, [at]: e.target.value })} /></Field>}
    <div className="row wrap">{stock.length ? <Button icon="plus" disabled={!free.length} onClick={() => up([...mine, { sid: '', qty: '' }])}>Add an ingredient</Button> : <p className="dim">Add ingredients on the Ingredients tab to build a recipe.</p>}{!mine.length && other && <Button onClick={() => up(lines[other.name].map(x => ({ ...x })))}>Start from {other.name}</Button>}</div>
    <p className="k-sum">{cost === null ? <>It sells for <b>{money(price, cur)}</b>.</> : <>It sells for <b>{money(price, cur)}</b> and costs <b>{money(cost, cur)}</b>, so you keep <b className={price >= cost ? 'up' : 'late-text'}>{money(price - cost, cur)}</b>{price > 0 && `, or ${Math.round(((price - cost) / price) * 100)}%`}.</>}{mine.some(l => l.sid && !stock.find(x => x.id === l.sid)?.cost) && <span className="dim"> Some ingredients have no price yet, so the real cost is higher.</span>}</p>
    <Button type="submit" kind="main" disabled={busy}>Save recipe</Button>
  </form>
}
