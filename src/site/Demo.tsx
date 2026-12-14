import { Link, useNavigate } from 'react-router'
import { api } from '../lib/api.ts'
import { Icon } from '../lib/icons.tsx'
import { Logo, useAct, usePageTitle } from '../lib/ui.tsx'
import './site.css'

const ROLES = [['guest', 'qr', 'Guest', 'Sit at a table, order, play and split the bill'], ['waiter', 'map', 'Waiter', 'Answer calls and approve orders on the live hall'], ['kitchen', 'chef', 'Kitchen', 'Cook the tickets as they arrive at each station'], ['driver', 'bike', 'Driver', 'Bring an order to the door and take the payment'], ['owner', 'chart', 'Owner', 'See sales, edit the menu and redesign the hall']] as const
export default function Demo() {
  usePageTitle('Live demo')
  const go = useNavigate(), { act, busy } = useAct()
  return <main className="demo">
    <Link to="/" className="home"><Logo /></Link>
    <h1>Who are you tonight?</h1>
    <p>Anaar House is a made-up restaurant in the middle of service. Open the guest view on your phone and the waiter view on a laptop to see them talk to each other.</p>
    <p><Link to="/r/anaar-house">See the website Anaar House gets</Link></p>
    <div className="demo-roles">{ROLES.map(([r, i, n, t]) => <button type="button" key={r} disabled={busy} onClick={() => act(async () => go((await api('/demo', { role: r })).to))}><Icon n={i} size={34} /><b>{n}</b><span>{t}</span></button>)}</div>
  </main>
}
