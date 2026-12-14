import { useCallback, useEffect, useState } from 'react'
import type { Branch } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { api } from '../lib/api.ts'
import { Button, Empty, Field, Sheet, Spinner, Switch, useAct } from '../lib/ui.tsx'
import { HALLS } from '../site/Account.tsx'
import { Page, switchBranch, useStaff } from './Staff.tsx'

type B = Branch & { currency: string; sales: number; open: number }
const STATE: Record<Branch['status'], string> = { pending: 'Waiting for approval', declined: 'Not approved', trial: 'Free trial', active: 'Active', paused: 'Paused' }
/** Every restaurant of one owner, side by side. */
export default function Branches() {
  const { s } = useStaff(), here = s.restaurant, [list, setList] = useState<B[] | null>(null), [bad, setBad] = useState(false), [f, setF] = useState<{ name: string; menu: boolean; start: string } | null>(null), { act, busy } = useAct()
  const load = useCallback(() => { setBad(false); api<B[]>('/staff/branches').then(setList, () => setBad(true)) }, []); useEffect(load, [load])
  const sums = [...(list ?? []).reduce((m, b) => m.set(b.currency, (m.get(b.currency) ?? 0) + b.sales), new Map<string, number>())]
  return <Page title="Branches" actions={<Button kind="main" icon="plus" onClick={() => setF({ name: '', menu: true, start: 'cafe' })}>Add a branch</Button>}>
    {!list ? bad ? <Empty icon="shop" title="Your branches did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner /> : <>
      <p className="dim">{list.length === 1 ? 'Opening a second place? Add it here and switch between them with one login.' : <>All branches together sold <b>{sums.map(([c, n]) => money(n, c)).join(' and ')}</b> today.</>}</p>
      <ul className="k-list">{list.map(b => <li key={b.id} className="k-row"><span className="grow"><b>{b.name}</b><small className="dim">{STATE[b.status]}{(b.status === 'trial' || b.status === 'active') && `, ${b.open} ${b.open === 1 ? 'open bill' : 'open bills'}`}</small></span><span className="k-have"><b className="num">{money(b.sales, b.currency)}</b><small className="dim">today</small></span>{b.id === here.id ? <span className="k-here">You are here</span> : <Button small disabled={busy || b.status === 'pending' || b.status === 'declined'} onClick={() => act(() => switchBranch(b.id))}>Open</Button>}</li>)}</ul></>}
    <Sheet open={!!f} onClose={() => setF(null)} title="Add a branch">{f && <form className="fields" onSubmit={async e => { e.preventDefault(); if (await act(() => api('/staff/branches', f), 'Branch sent for approval')) { setF(null); load() } }}>
      <Field label="Name" hint="Guests see it on the menu, so add the street or area"><input required minLength={2} maxLength={60} value={f.name} placeholder={`${here.name} Harbour`} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Switch on={f.menu} label={`Copy the menu of ${here.name}`} onChange={menu => setF({ ...f, menu })} /><Field label="Start the hall from"><select value={f.start} onChange={e => setF({ ...f, start: e.target.value })}>{HALLS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
      <p className="dim">Each branch has its own staff, tables, stock, customers and sales. We approve new branches like a new signup, and agree the price with you.</p><Button type="submit" kind="main" disabled={busy}>Add branch</Button></form>}</Sheet>
  </Page>
}
