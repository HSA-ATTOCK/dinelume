import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api } from '../lib/api.ts'
import { Button, Empty, Sheet, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

interface T { id: string; label: string; seats: number; qr: string }
export default function Codes() {
  const { s, menu } = useStaff(), [list, setList] = useState<(T & { svg: string })[]>([]), [renew, setRenew] = useState<T | null>(null), { act, busy } = useAct()
  const load = useCallback(async () => { const l = await api<T[]>('/staff/qr').catch(() => []); setList(await Promise.all(l.map(async t => ({ ...t, svg: await QRCode.toString(`${location.origin}/t/${t.qr}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1d0f1a', light: '#ffffff' } }) })))) }, [])
  useEffect(() => { void load() }, [load, s.plan])
  const [door, setDoor] = useState(''), [till, setTill] = useState(''), queueOn = s.restaurant.settings.queueOn, prize = menu.dishes.find(d => d.id === s.restaurant.settings.rewardDishId), g = s.restaurant.settings
  useEffect(() => { if (prize) void QRCode.toString(`${location.origin}/card/${s.restaurant.slug}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1d0f1a', light: '#ffffff' } }).then(setTill); else setTill('') }, [!prize, s.restaurant.slug])
  useEffect(() => { if (queueOn) void QRCode.toString(`${location.origin}/queue/${s.restaurant.slug}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1d0f1a', light: '#ffffff' } }).then(setDoor); else setDoor('') }, [queueOn, s.restaurant.slug])
  const local = ['localhost', '127.0.0.1'].includes(location.hostname)
  return <Page title="Table codes" actions={<><a className="btn btn-soft" href={`/book/${s.restaurant.slug}`} target="_blank" rel="noreferrer">Open your booking page</a><Button kind="main" icon="print" disabled={!list.length} onClick={() => { void api('/staff/setup', { key: 'codes' }).catch(() => {}); print() }}>Print all</Button></>}>
    <p className="dim no-print">Print these, cut them out and put one on each table. Guests scan the code to order.{till && ' The loyalty card code goes on your counter, so guests can get a card on their phone.'}{door && ' The queue code is for your entrance.'}</p>
    {local && <p className="blocked no-print">These codes point to this computer only. Print them after the app is online at its own web address.</p>}
    {!list.length && <Empty icon="qr" title="No tables yet" text="Add tables on the Hall map page first." />}
    <ul className="codes">{till && <li><div className="code-card"><b className="code-name">{s.restaurant.name}</b><img src={'data:image/svg+xml;utf8,' + encodeURIComponent(till)} alt="Code for the loyalty card" /><span>{g.rewardMode === 'visits' ? `${g.rewardVisits} stamps, one free ${prize?.name}` : `${g.rewardThreshold} points, one free ${prize?.name}`}</span><strong className="door">Get your loyalty card</strong></div><div className="row no-print"><a className="btn btn-soft small grow" href={'/card/' + s.restaurant.slug} target="_blank" rel="noreferrer">Open</a></div></li>}{door && <li><div className="code-card"><b className="code-name">{s.restaurant.name}</b><img src={'data:image/svg+xml;utf8,' + encodeURIComponent(door)} alt="Code for the walk-in queue" /><span>Every table taken?</span><strong className="door">Join the queue</strong></div><div className="row no-print"><a className="btn btn-soft small grow" href={'/queue/' + s.restaurant.slug} target="_blank" rel="noreferrer">Open</a></div></li>}{list.map(t => <li key={t.id}><div className="code-card"><b className="code-name">{s.restaurant.name}</b><img src={'data:image/svg+xml;utf8,' + encodeURIComponent(t.svg)} alt={`Code for table ${t.label}`} /><span>Scan to order</span><strong>{t.label}</strong></div><div className="row no-print"><a className="btn btn-soft small grow" href={'/t/' + t.qr} target="_blank" rel="noreferrer">Open</a><Button small onClick={() => setRenew(t)}>Replace</Button></div></li>)}</ul>
    <Sheet open={!!renew} onClose={() => setRenew(null)} title={`Replace the code for table ${renew?.label}?`}><div className="stack"><p>The printed code stops working straight away. You will need to print the new one.</p><Button kind="danger" disabled={busy} onClick={async () => { if (await act(() => api(`/staff/qr/${renew!.id}/renew`, {}), 'New code ready to print')) { setRenew(null); void load() } }}>Replace the code</Button></div></Sheet>
  </Page>
}
