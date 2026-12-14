import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Member } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { api, now } from '../lib/api.ts'
import { Button, Empty, Field, IconButton, Sheet, Spinner, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

const ago = (at: number | null) => { if (!at) return 'Not yet'; const d = Math.floor((now() - at) / 86400e3); return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago` }
const MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, i, 1))), born = (b: string) => `${+b.slice(3)} ${MONTHS[+b.slice(0, 2) - 1]}`
const NEW = { phone: '', name: '', email: '', day: '', month: '', fresh: true }
/** Guests who gave their phone number for rewards. */
export default function Customers() {
  const { s, menu, me } = useStaff(), g = s.restaurant.settings, cur = s.restaurant.currency, [list, setList] = useState<Member[] | null>(null), [bad, setBad] = useState(false), [q, setQ] = useState(''), [gone, setGone] = useState<Member | null>(null), [f, setF] = useState<typeof NEW | null>(null), { act, busy } = useAct()
  const load = () => { setBad(false); api<Member[]>('/staff/members').then(setList, () => setBad(true)) }
  useEffect(load, [])
  const stamps = g.rewardMode === 'visits', need = stamps ? g.rewardVisits : g.rewardThreshold, dish = menu.dishes.find(d => d.id === g.rewardDishId)?.name, has = (m: Member) => stamps ? m.stamps : m.points
  const shown = list?.filter(m => `${m.name} ${m.phone}`.toLowerCase().includes(q.trim().toLowerCase())), back = list?.filter(m => m.visits > 1).length ?? 0, away = list?.filter(m => m.lastAt && now() - m.lastAt > g.winbackDays * 86400e3) ?? []
  const edit = (m: Member) => setF({ phone: m.phone, name: m.name, email: m.email ?? '', day: m.birthday ? String(+m.birthday.slice(3)) : '', month: m.birthday?.slice(0, 2) ?? '', fresh: false })
  return <Page title="Customers" actions={<Button icon="plus" onClick={() => setF(NEW)}>Add a customer</Button>}>
    <p className="dim l-lead">{dish ? `One free ${dish} for every ${need} ${stamps ? 'paid visits' : 'points'}.` : 'Rewards are off, so new guests cannot join.'}{me.role === 'owner' && <> <Link to="/app/settings">Change it in Settings</Link></>}</p>
    {!list ? bad ? <Empty icon="users" title="The list did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner /> : !list.length ? <Empty icon="gift" title="No customers yet" text="Guests appear here when they enter their phone number to collect rewards." /> : <>
      <div className="row wrap c-top"><input type="search" aria-label="Search by name or phone" placeholder="Search by name or phone" value={q} onChange={e => setQ(e.target.value)} /><p><b>{list.length}</b> {list.length === 1 ? 'customer' : 'customers'}, <b>{back}</b> came back more than once</p></div>
      {away.length > 0 && <p className="dim l-lead">{away.length} {away.length === 1 ? 'guest has' : 'guests have'} not been here for {g.winbackDays} days or more. {g.winbackOn ? `We email the ${away.filter(m => m.news).length} who agreed to offers.` : me.role === 'owner' && <Link to="/app/settings">Email them an offer</Link>}</p>}
      <ul className="c-list">{shown!.map(m => <li key={m.phone}>
        <div className="c-who"><b>{m.name || 'No name'}</b><a href={'tel:' + m.phone}>{m.phone}</a>{m.birthday && <small className="dim">Birthday {born(m.birthday)}</small>}</div>
        <dl><div><dt>Visits</dt><dd>{m.visits}</dd></div><div><dt>Spent</dt><dd>{money(m.spent, cur)}</dd></div><div><dt>Last here</dt><dd>{ago(m.lastAt)}</dd></div><div><dt>{stamps ? 'Stamps' : 'Points'}</dt><dd className={dish && has(m) >= need ? 'up' : ''}>{dish && has(m) >= need ? 'Free dish ready' : `${has(m)} of ${need}`}</dd></div></dl>
        <Button small onClick={() => edit(m)}>Edit</Button><IconButton n="trash" label={`Delete ${m.name || m.phone}`} onClick={() => setGone(m)} />
      </li>)}</ul>{!shown!.length && <p className="dim">Nobody matches “{q}”.</p>}</>}
    <Sheet open={!!f} onClose={() => setF(null)} title={f?.fresh ? 'Add a customer' : f?.name || 'Customer'}>{f && <form className="fields" onSubmit={async e => { e.preventDefault(); if (await act(() => api('/staff/member', { phone: f.phone, name: f.name, email: f.email, birthday: f.day && f.month ? `${f.month}-${f.day.padStart(2, '0')}` : null }), 'Customer saved')) { setF(null); load() } }}>
      <Field label="Phone"><input type="tel" required readOnly={!f.fresh} maxLength={30} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field><Field label="Name"><input required maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label="Email" hint="Used for the birthday offer"><input type="email" maxLength={120} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
      <div className="fields two"><Field label="Birthday, day"><select value={f.day} onChange={e => setF({ ...f, day: e.target.value })}><option value="">Not known</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></Field><Field label="Month"><select value={f.month} onChange={e => setF({ ...f, month: e.target.value })}><option value="">Not known</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select></Field></div><Button type="submit" kind="main" disabled={busy}>Save customer</Button></form>}</Sheet>
    <Sheet open={!!gone} onClose={() => setGone(null)} title={`Delete ${gone?.name || 'this customer'}?`}><div className="stack"><p>Their phone number, visits and rewards are removed for good. Past sales stay in your reports.</p><div className="row"><Button className="grow" onClick={() => setGone(null)}>Keep</Button><Button className="grow" kind="danger" disabled={busy} onClick={async () => { if (await act(() => api('/staff/member/delete', { phone: gone!.phone }), 'Customer deleted')) { setGone(null); load() } }}>Delete</Button></div></div></Sheet>
  </Page>
}
