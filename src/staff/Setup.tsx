import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { SetupStep } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { Icon } from '../lib/icons.tsx'
import { Button, useAct } from '../lib/ui.tsx'
import { useStaff } from './Staff.tsx'

const STEPS: Record<string, [string, string, string]> = {
  details: ['Add your address and phone', 'Guests see them on your website, bookings and receipts.', '/app/settings'], menu: ['Put your dishes on the menu', 'Take a photo of your paper menu, or type them in. Three is enough to start.', '/app/menu'],
  hall: ['Draw your hall', 'Place your tables where they really stand.', '/app/hall'], rules: ['Check your tax, service charge and hours', 'These decide every bill and every booking.', '/app/settings'], codes: ['Print the table codes', 'One for each table. Guests scan it to order.', '/app/codes'],
  team: ['Give your team their logins', 'Waiters, kitchen, managers and drivers each see only what they need.', '/app/team'], order: ['Take a test order', 'Seat a table on the Floor page, order something and cook it.', '/app/floor'],
  site: ['Switch on your website', 'Your menu, photos, bookings and takeaway on one page.', '/app/website'], google: ['Link your Google reviews', 'Guests get the link after they rate their meal.', '/app/settings'],
}
/** What a new owner still has to do. It ticks itself off and goes away when everything is done. */
export function Setup() {
  const { s, me } = useStaff(), [d, setD] = useState<{ hidden: boolean; steps: SetupStep[] } | null>(null), { act, busy } = useAct()
  const load = () => api('/staff/setup').then(setD, () => {}); useEffect(() => { void load() }, [s.visits.length])
  if (!d || d.hidden) return null
  const steps = d.steps.filter(x => STEPS[x.key] && (me.role === 'owner' || !['/app/settings', '/app/team'].includes(STEPS[x.key][2]))), done = steps.filter(x => x.done).length, next = steps.find(x => !x.done)
  if (!next) return null
  const tick = (key: string) => act(async () => { await api('/staff/setup', { key }); await load() })
  return <section className="setup"><header className="row between wrap"><div><h2>Get {s.restaurant.name} ready</h2><p className="dim">{done} of {steps.length} done</p></div><Button small kind="ghost" disabled={busy} onClick={() => act(async () => { await api('/staff/setup', { hidden: true }); await load() })}>Hide this list</Button></header>
    <div className="setup-bar" role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
    <ol>{steps.map(x => { const [name, text, to] = STEPS[x.key]; return <li key={x.key} className={x.done ? 'done' : x === next ? 'next' : ''}><i>{x.done && <Icon n="check" size={16} />}</i><div className="grow"><b>{name}</b>{x === next && <p className="dim">{text}</p>}</div>{!x.done && <>{x === next && (x.key === 'rules' || x.key === 'codes' || x.key === 'hall') && <Button small kind="ghost" disabled={busy} onClick={() => tick(x.key)}>Already done</Button>}<Link className={`btn small ${x === next ? 'btn-main' : 'btn-soft'}`} to={to} aria-label={`Open: ${name}`}>Open</Link></>}</li> })}</ol>
  </section>
}
