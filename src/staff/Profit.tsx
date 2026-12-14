import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { ProfitRow } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { api } from '../lib/api.ts'
import { Button, Empty, Segments, Spinner } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

/** Which dishes earn the money, and which ones only look busy. */
export default function Profit() {
  const { s } = useStaff(), cur = s.restaurant.currency, $ = (n: number) => money(n, cur), [days, setDays] = useState<'7' | '30' | '90'>('30'), [rows, setRows] = useState<ProfitRow[] | null>(null), [bad, setBad] = useState(false)
  const load = () => { setBad(false); api<{ rows: ProfitRow[] }>('/staff/profit?days=' + days).then(x => setRows(x.rows), () => setBad(true)) }; useEffect(load, [days])
  const pick = <Segments label="Period" value={days} onChange={setDays} options={[['7', '7 days'], ['30', '30 days'], ['90', '90 days']]} />
  if (!rows) return <Page title="Profit">{bad ? <Empty icon="coins" title="This did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner text="Adding it up" />}</Page>
  const known = rows.filter(r => r.cost !== null).map(r => ({ ...r, cost: r.cost!, kept: r.sales - r.cost! * r.qty })).sort((a, b) => b.kept - a.kept || b.price - b.cost - (a.price - a.cost)), open = rows.filter(r => r.cost === null), sales = known.reduce((n, r) => n + r.sales, 0), kept = known.reduce((n, r) => n + r.kept, 0), top = Math.max(1, ...known.map(r => r.kept)), missed = open.reduce((n, r) => n + r.sales, 0)
  const name = (r: ProfitRow) => r.name + (r.size ? `, ${r.size}` : '')
  return <Page title="Profit" actions={pick}>
    {!known.length ? <Empty icon="coins" title="Say what your dishes cost" text="Type what each dish costs to make, or build its recipe. This page then shows what you keep from every sale."><Link className="btn btn-main" to="/app/stock">Open Stock</Link></Empty> : <>
      <section className="pr-top"><p>You kept</p><strong className="num">{$(kept)}</strong><p className="dim">from {$(sales)} of sales{sales > 0 && `, or ${Math.round((kept / sales) * 100)}%`}. Only ingredients are taken off. Wages, rent and tax are not.</p></section>
      <div className="scroll-x"><table className="t-table"><thead><tr><th scope="col">Dish</th><th scope="col">Sold</th><th scope="col">Price</th><th scope="col">Costs</th><th scope="col">Keep on each</th><th scope="col">Kept in total</th></tr></thead>
        <tbody>{known.map(r => { const pct = r.price ? Math.round(((r.price - r.cost) / r.price) * 100) : 0; return <tr key={r.dishId + r.size}><th scope="row">{name(r)}{r.kept > 0 && <i style={{ width: `${(r.kept / top) * 100}%` }} />}</th><td>{r.qty}</td><td>{$(r.price)}</td><td>{$(r.cost)}</td><td className={pct < 40 ? 'late-text' : ''}>{$(r.price - r.cost)} <small>{pct}%</small></td><td><b>{$(r.kept)}</b></td></tr> })}</tbody></table></div>
      <p className="dim">Dishes that keep less than 40% of their price are marked. Costs use today's ingredient prices.</p></>}
    {open.length > 0 && known.length > 0 && <section className="stack"><h2>Without a cost yet</h2><p className="dim">{open.map(name).join(', ')}.{missed > 0 && ` These brought in ${$(missed)} that is not counted above.`} <Link to="/app/stock">Add their costs</Link></p></section>}
  </Page>
}
