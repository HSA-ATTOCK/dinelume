import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Member } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { api, now } from '../lib/api.ts'
import { Button, Empty, IconButton, Sheet, Spinner, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

const ago = (at: number | null) => { if (!at) return 'Not yet'; const d = Math.floor((now() - at) / 86400e3); return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago` }
/** Guests who gave their phone number for rewards. */
export default function Customers() {
  const { s, menu, me } = useStaff(), g = s.restaurant.settings, cur = s.restaurant.currency, [list, setList] = useState<Member[] | null>(null), [bad, setBad] = useState(false), [q, setQ] = useState(''), [gone, setGone] = useState<Member | null>(null), { act, busy } = useAct()
  const load = () => { setBad(false); api<Member[]>('/staff/members').then(setList, () => setBad(true)) }
  useEffect(load, [])
  const stamps = g.rewardMode === 'visits', need = stamps ? g.rewardVisits : g.rewardThreshold, dish = menu.dishes.find(d => d.id === g.rewardDishId)?.name, has = (m: Member) => stamps ? m.stamps : m.points
  const shown = list?.filter(m => `${m.name} ${m.phone}`.toLowerCase().includes(q.trim().toLowerCase())), back = list?.filter(m => m.visits > 1).length ?? 0
  return <Page title="Customers">
    <p className="dim l-lead">{dish ? `One free ${dish} for every ${need} ${stamps ? 'paid visits' : 'points'}.` : 'Rewards are off, so new guests cannot join.'}{me.role === 'owner' && <> <Link to="/app/settings">Change it in Settings</Link></>}</p>
    {!list ? bad ? <Empty icon="users" title="The list did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner /> : !list.length ? <Empty icon="gift" title="No customers yet" text="Guests appear here when they enter their phone number to collect rewards." /> : <>
      <div className="row wrap c-top"><input type="search" aria-label="Search by name or phone" placeholder="Search by name or phone" value={q} onChange={e => setQ(e.target.value)} /><p><b>{list.length}</b> {list.length === 1 ? 'customer' : 'customers'}, <b>{back}</b> came back more than once</p></div>
      <ul className="c-list">{shown!.map(m => <li key={m.phone}>
        <div className="c-who"><b>{m.name || 'No name'}</b><a href={'tel:' + m.phone}>{m.phone}</a></div>
        <dl><div><dt>Visits</dt><dd>{m.visits}</dd></div><div><dt>Spent</dt><dd>{money(m.spent, cur)}</dd></div><div><dt>Last here</dt><dd>{ago(m.lastAt)}</dd></div><div><dt>{stamps ? 'Stamps' : 'Points'}</dt><dd className={dish && has(m) >= need ? 'up' : ''}>{dish && has(m) >= need ? 'Free dish ready' : `${has(m)} of ${need}`}</dd></div></dl>
        <IconButton n="trash" label={`Delete ${m.name || m.phone}`} onClick={() => setGone(m)} />
      </li>)}</ul>{!shown!.length && <p className="dim">Nobody matches “{q}”.</p>}</>}
    <Sheet open={!!gone} onClose={() => setGone(null)} title={`Delete ${gone?.name || 'this customer'}?`}><div className="stack"><p>Their phone number, visits and rewards are removed for good. Past sales stay in your reports.</p><div className="row"><Button className="grow" onClick={() => setGone(null)}>Keep</Button><Button className="grow" kind="danger" disabled={busy} onClick={async () => { if (await act(() => api('/staff/member/delete', { phone: gone!.phone }), 'Customer deleted')) { setGone(null); load() } }}>Delete</Button></div></div></Sheet>
  </Page>
}
