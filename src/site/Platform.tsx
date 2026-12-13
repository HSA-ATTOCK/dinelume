import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { PLANS, type PlanId } from '../../shared/config.ts'
import type { Restaurant } from '../../shared/types.ts'
import { api, type ApiError } from '../lib/api.ts'
import { Button, Field, Logo, Sheet, Spinner, useAct, usePageTitle } from '../lib/ui.tsx'
import { CURRENCIES, HALLS, ZONES } from './Account.tsx'
import './site.css'

type R = Restaurant & { tables: number; orders7: number; siteOn: boolean; owner: string | null; created: number }
const NEW = { name: '', ownerName: '', email: '', password: '', currency: 'USD', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, start: 'hall' }
export default function Platform() {
  usePageTitle('Restaurants')
  const [list, setList] = useState<R[] | null>(null), [out, setOut] = useState(false), [f, setF] = useState<typeof NEW | null>(null), [pw, setPw] = useState<{ current: string; next: string } | null>(null), { act, busy } = useAct(), go = useNavigate()
  const load = useCallback(() => api<R[]>('/platform/restaurants').then(setList, (e: ApiError) => { if (e.status === 401) setOut(true) }), []); useEffect(() => { void load() }, [load])
  if (out) return <Navigate to="/login" replace />
  if (!list) return <div style={{ height: '100dvh' }}><Spinner /></div>
  const set = (r: R, x: Partial<{ plan: PlanId; status: R['status']; extendDays: number }>, ok: string) => act(async () => { await api('/platform/restaurants/' + r.id, { plan: r.plan, status: r.status, ...x }); await load() }, ok)
  const on = (k: keyof typeof NEW) => (e: { target: { value: string } }) => setF(v => v && { ...v, [k]: e.target.value }), real = list.filter(r => !r.demo)
  return <main className="platform">
    <div className="row between wrap"><Logo /><div className="row wrap"><Button small kind="ghost" onClick={() => setPw({ current: '', next: '' })}>Change password</Button><Button small kind="ghost" onClick={async () => { await api('/logout', {}).catch(() => {}); go('/login') }}>Sign out</Button></div></div>
    <div className="row between wrap"><div><h1>Restaurants</h1><p className="dim">{real.filter(r => r.status === 'active').length} active, {real.filter(r => r.status === 'trial').length} on trial, {real.filter(r => r.status === 'paused').length} paused</p></div><Button kind="main" icon="plus" onClick={() => setF(NEW)}>Add a restaurant</Button></div>
    <ul className="p-list">{list.map(r => { const days = Math.ceil((r.trialEnds - Date.now()) / 86400e3); return <li key={r.id}>
      <div><h2>{r.name}</h2><small className="dim">{r.demo ? 'Demo restaurant for your sales site' : r.owner}</small>{r.siteOn && <a className="p-site" href={'/r/' + r.slug} target="_blank" rel="noreferrer">Open website</a>}</div><div>{r.tables} tables</div><div>{r.orders7} orders this week</div>
      {r.demo ? <><span /><span /><Button small icon="refresh" disabled={busy} onClick={() => act(async () => { await api('/platform/demo/reset', {}); await load() }, 'Demo reset')}>Reset demo</Button></> : <>
        <select aria-label={`Plan for ${r.name}`} value={r.plan} disabled={busy} onChange={e => set(r, { plan: e.target.value as PlanId }, 'Plan changed')}>{Object.entries(PLANS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</select>
        <select aria-label={`Status of ${r.name}`} value={r.status} disabled={busy} onChange={e => set(r, { status: e.target.value as R['status'] }, 'Status changed')}><option value="trial">{days > 0 ? `Trial, ${days}d left` : 'Trial ended'}</option><option value="active">Active</option><option value="paused">Paused</option></select>
        {r.status === 'trial' ? <Button small disabled={busy} onClick={() => set(r, { extendDays: 7 }, 'Trial extended by 7 days')}>+7 days</Button> : <span />}</>}
    </li> })}</ul>
    <Sheet open={!!f} onClose={() => setF(null)} title="Add a restaurant">{f && <form className="fields" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/platform/restaurants', f), 'Restaurant added')) { setF(null); void load() } }}><Field label="Restaurant name"><input required minLength={2} maxLength={60} value={f.name} onChange={on('name')} /></Field><div className="fields two"><Field label="Owner's name"><input required maxLength={60} value={f.ownerName} onChange={on('ownerName')} /></Field><Field label="Owner's email"><input type="email" required value={f.email} onChange={on('email')} autoComplete="off" /></Field></div><Field label="First password" hint="Give this to the owner. They can change it later."><input required minLength={8} value={f.password} onChange={on('password')} autoComplete="off" /></Field><div className="fields two"><Field label="Currency"><select value={f.currency} onChange={on('currency')}>{CURRENCIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field><Field label="Time zone"><select value={f.tz} onChange={on('tz')}>{ZONES.map(z => <option key={z}>{z}</option>)}</select></Field></div><Field label="Start the hall from"><select value={f.start} onChange={on('start')}>{HALLS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field><Button type="submit" kind="main" disabled={busy}>Add restaurant</Button></form>}</Sheet>
    <Sheet open={!!pw} onClose={() => setPw(null)} title="Change password">{pw && <form className="fields" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/password', pw), 'Password changed')) setPw(null) }}><Field label="Current password"><input type="password" required autoComplete="current-password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} /></Field><Field label="New password"><input type="password" required minLength={8} autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} /></Field><Button type="submit" kind="main" disabled={busy}>Change password</Button></form>}</Sheet>
  </main>
}
