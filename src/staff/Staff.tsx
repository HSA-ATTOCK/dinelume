import { createContext, lazy, Suspense, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { ROLE_LABEL, type Me, type Menu, type Role, type StaffState } from '../../shared/types.ts'
import { api, useLive } from '../lib/api.ts'
import { keep, kept } from '../lib/keep.ts'
import { pushAgain, pushOff } from '../lib/push.ts'
import { Alerts } from './Alerts.tsx'
import { OutboxBar } from './Outbox.tsx'
import { brandVars } from '../lib/color.ts'
import { chime, setSound, soundOn } from '../lib/sound.ts'
import { Icon, type IconName } from '../lib/icons.tsx'
import { IconButton, Mark, Problem, Button, Sheet, Spinner, usePageTitle } from '../lib/ui.tsx'
import { stageOf } from './stage.ts'
import './staff.css'

const floor = () => import('./Floor.tsx'), kitchen = () => import('./Kitchen.tsx')
const Floor = lazy(floor), Kitchen = lazy(kitchen), Bookings = lazy(() => import('./Bookings.tsx')), Overview = lazy(() => import('./Overview.tsx'))
const Takeaways = lazy(() => import('./Takeaways.tsx')), Languages = lazy(() => import('./Languages.tsx')), Customers = lazy(() => import('./Customers.tsx')), Replay = lazy(() => import('./Replay.tsx'))
const MenuAdmin = lazy(() => import('./MenuAdmin.tsx')), HallPage = lazy(() => import('./HallPage.tsx')), Codes = lazy(() => import('./Codes.tsx')), WebsitePage = lazy(() => import('./WebsitePage.tsx')), Team = lazy(() => import('./Team.tsx')), SettingsPage = lazy(() => import('./SettingsPage.tsx'))
const AskPage = lazy(() => import('./Ask.tsx')), Tomorrow = lazy(() => import('./Tomorrow.tsx'))
const Scan = lazy(() => import('./Scan.tsx'))
const StockPage = lazy(() => import('./StockPage.tsx')), Profit = lazy(() => import('./Profit.tsx')), Shifts = lazy(() => import('./Shifts.tsx')), Cards = lazy(() => import('./Cards.tsx')), Branches = lazy(() => import('./Branches.tsx')), BillingPage = lazy(() => import('./BillingPage.tsx')), Driver = lazy(() => import('./Driver.tsx'))

interface Ctx { s: StaffState; menu: Menu; me: Me; online: boolean; refreshMe: () => void }
const StaffCtx = createContext<Ctx | null>(null)
export const useStaff = () => useContext(StaffCtx)!

/** Opens another restaurant of the same owner. Everything on screen belongs to one restaurant, so it starts fresh. */
export const switchBranch = async (id: string) => { await api('/branch', { id }); location.href = '/app' }

const ALL: Role[] = ['owner', 'manager', 'waiter', 'kitchen'], BOSS: Role[] = ['owner', 'manager'], HALL: Role[] = ['owner', 'manager', 'waiter']
const NAV: { to: string; icon: IconName; name: string; roles: Role[]; group?: string }[] = [
  { to: '/app', icon: 'chart', name: 'Today', roles: BOSS }, { to: '/app/floor', icon: 'map', name: 'Floor', roles: HALL }, { to: '/app/kitchen', icon: 'chef', name: 'Kitchen', roles: ALL }, { to: '/app/bookings', icon: 'calendar', name: 'Bookings', roles: HALL }, { to: '/app/takeaway', icon: 'bag', name: 'Takeaway', roles: HALL }, { to: '/app/deliveries', icon: 'bike', name: 'Deliveries', roles: ['driver'] }, { to: '/app/tomorrow', icon: 'sun', name: 'What to expect', roles: BOSS }, { to: '/app/ask', icon: 'spark', name: 'Ask', roles: BOSS },
  { to: '/app/menu', icon: 'book', name: 'Menu', roles: BOSS, group: 'Food' }, { to: '/app/stock', icon: 'box', name: 'Stock', roles: [...BOSS, 'kitchen'], group: 'Food' }, { to: '/app/profit', icon: 'coins', name: 'Profit', roles: BOSS, group: 'Food' }, { to: '/app/languages', icon: 'words', name: 'Languages', roles: BOSS, group: 'Food' },
  { to: '/app/customers', icon: 'star', name: 'Customers', roles: BOSS, group: 'Guests' }, { to: '/app/scan', icon: 'scan', name: 'Loyalty cards', roles: HALL, group: 'Guests' }, { to: '/app/cards', icon: 'gift', name: 'Gift cards', roles: HALL, group: 'Guests' }, { to: '/app/website', icon: 'globe', name: 'Website', roles: BOSS, group: 'Guests' },
  { to: '/app/shifts', icon: 'clock', name: 'Shifts', roles: [...ALL, 'driver'], group: 'People' }, { to: '/app/team', icon: 'users', name: 'Team', roles: ['owner'], group: 'People' },
  { to: '/app/hall', icon: 'plan', name: 'Hall map', roles: BOSS, group: 'Restaurant' }, { to: '/app/codes', icon: 'qr', name: 'Table codes', roles: BOSS, group: 'Restaurant' }, { to: '/app/replay', icon: 'play', name: 'Replay', roles: BOSS, group: 'Restaurant' }, { to: '/app/branches', icon: 'shop', name: 'Branches', roles: ['owner'], group: 'Restaurant' }, { to: '/app/billing', icon: 'bill', name: 'Billing', roles: ['owner'], group: 'Restaurant' }, { to: '/app/settings', icon: 'gear', name: 'Settings', roles: ['owner'], group: 'Restaurant' },
]

/** What this device remembers for when the internet is gone. Signing out forgets it. */
const LAST = 'last', forget = () => { for (const k of ['me', 'state', 'menu']) keep(`${LAST}:${k}`, null) }
/** Puts the pages staff need most on the device, so they open without internet. */
async function prepare() {
  await Promise.all([floor(), kitchen()]); if (!('caches' in window)) return
  const c = await caches.open('shell-v1'), files = performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => u.origin === location.origin && u.pathname.startsWith('/assets/')).map(u => u.pathname)
  for (const f of new Set(files)) if (!await c.match(f)) await c.add(f).catch(() => {})
}

export default function Staff() {
  const [me, setMe] = useState<Me | null | undefined>(), go = useNavigate()
  const load = () => { api<{ me: Me | null }>('/me').then(r => { const old = kept<Me>(LAST + ':me'); if (old && (old.id !== r.me?.id || old.restaurant?.id !== r.me.restaurant?.id)) forget(); if (r.me) keep(LAST + ':me', r.me); setMe(r.me) }, () => { setMe(m => m ?? kept<Me>(LAST + ':me') ?? undefined); setTimeout(load, 5000) }) }
  useEffect(load, [])
  const out = async () => { await Promise.race([pushOff().catch(() => {}), new Promise(r => setTimeout(r, 3000))]); forget(); await api('/logout', {}).catch(() => {}); go('/login') }
  if (me === undefined) return <div style={{ height: '100dvh' }}><Spinner text="Opening the restaurant" /></div>
  if (!me) return <Navigate to="/login" replace />
  if (me.role === 'platform' || !me.restaurant) return <Navigate to="/admin" replace />
  if (me.restaurant.status === 'pending' || me.restaurant.status === 'declined') return <Approval me={me} check={load} onOut={out} />
  return <Shell me={me} refreshMe={load} onOut={out} />
}

/** What a new owner sees until the seller has answered. It opens by itself after a yes. */
function Approval({ me, check, onOut }: { me: Me; check: () => void; onOut: () => void }) {
  const r = me.restaurant!, waits = r.status === 'pending'
  usePageTitle(waits ? 'Waiting for approval' : 'Not approved')
  useEffect(() => { if (!waits) return; const i = setInterval(check, 8000); return () => clearInterval(i) }, [waits])
  return <Problem title={waits ? `${r.name} is waiting for approval` : `${r.name} was not approved`} text={waits ? `We check every new restaurant before it opens, and may call you on ${r.settings.phone}. This page opens your restaurant as soon as we say yes.` : 'We could not approve this signup. If you think that is a mistake, talk to us and we will look again.'}>
    <div className="row wrap" style={{ justifyContent: 'center' }}>{!waits && <a className="btn btn-main" href="/#talk">Talk to us</a>}<a className={`btn ${waits ? 'btn-main' : 'btn-soft'}`} href="/demo">Try the demo</a><Button kind="ghost" onClick={onOut}>Sign out</Button></div>
  </Problem>
}

function Shell({ me, refreshMe, onOut }: { me: Me; refreshMe: () => void; onOut: () => void }) {
  const { state: s, menu, error, online } = useLive<StaffState, Menu>('/staff', k => {
    if (me.role === 'driver') { if (k === 'ready') chime('ready'); return }
    if (k === 'call' || k === 'pay') { if (me.role !== 'kitchen') chime('call') } else if (k === 'queue') { if (me.role !== 'kitchen') chime('order') } else if (k === 'order') chime('order'); else if (k === 'ready' && me.role !== 'kitchen') chime('ready')
  }, LAST)
  const [sound, setS] = useState(soundOn), [more, setMore] = useState(false), [bell, setBell] = useState(false), go = useNavigate(), nav = NAV.filter(n => n.roles.includes(me.role)), small = nav.length > 5 ? nav.slice(0, 4) : nav
  const { pathname } = useLocation()
  // The menu is longer than most screens, so keep the page you are on in sight.
  useEffect(() => { document.querySelector('.side a.active')?.scrollIntoView({ block: 'nearest' }) }, [pathname, !s])
  useEffect(() => {
    void pushAgain(); const t = import.meta.env.PROD ? setTimeout(() => void prepare().catch(() => {}), 4000) : 0
    // A tap on an alert while the app is already open.
    const hear = (e: MessageEvent) => { if (typeof e.data?.go === 'string' && e.data.go.startsWith('/app')) go(e.data.go) }
    navigator.serviceWorker?.addEventListener('message', hear); return () => { clearTimeout(t); navigator.serviceWorker?.removeEventListener('message', hear) }
  }, [])
  if (error?.status === 401) return <Navigate to="/login" replace />
  if (!s || !menu) return <div style={{ height: '100dvh' }}><Spinner text={online ? 'Opening the restaurant' : 'Waiting for a connection'} /></div>
  const alerts = s.calls.filter(c => !c.assignedTo).length + s.visits.filter(v => !v.takeaway).reduce((n, v) => n + v.orders.filter(o => o.status === 'placed').length + v.payments.filter(p => p.status === 'pending').length, 0)
  const badge: Record<string, number> = { '/app/floor': alerts, '/app/takeaway': s.visits.filter(v => v.takeaway && ['new', 'ready'].includes(stageOf(v))).length, '/app/deliveries': s.visits.filter(v => v.takeaway?.delivery && stageOf(v) === 'ready' && [null, me.id].includes(v.takeaway.delivery.driverId)).length }
  const link = (n: (typeof NAV)[number], close?: () => void) => <NavLink key={n.to} to={n.to} end={n.to === '/app'} onClick={close}><Icon n={n.icon} size={22} /><span>{n.name}</span>{badge[n.to] > 0 && <em aria-label={`${badge[n.to]} waiting`}>{badge[n.to]}</em>}</NavLink>
  const wide = nav.filter(n => n.group).length > 5, heads = (n: (typeof NAV)[number], i: number, l: typeof nav) => wide && n.group && n.group !== l[i - 1]?.group ? <h3 key={n.group}>{n.group}</h3> : null
  const places = me.branches.filter(b => b.status !== 'pending' && b.status !== 'declined'), pick = places.length > 1 && <select aria-label="Branch" value={s.restaurant.id} onChange={e => { void switchBranch(e.target.value).catch(() => location.reload()) }}>{places.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
  const toggle = () => { setSound(!sound); setS(!sound); if (!sound) chime('ready') }
  return (
    <StaffCtx value={{ s, menu, me, online, refreshMe }}>
      <div className="staff" style={brandVars(s.restaurant.color)}>
        <aside className="side">
          <div className="side-top">{s.restaurant.logo ? <img src={s.restaurant.logo} alt="" /> : <Mark size={30} />}{pick || <b>{s.restaurant.name}</b>}</div>
          <nav aria-label="Main">{nav.map((n, i) => [heads(n, i, nav), link(n)])}</nav>
          <div className="side-foot"><span className="grow"><b>{me.name}</b><small className="dim">{ROLE_LABEL[me.role]}</small></span><IconButton n="bell" label="Alerts on this phone" onClick={() => setBell(true)} /><IconButton n={sound ? 'sound' : 'mute'} label={sound ? 'Turn sound off' : 'Turn sound on'} onClick={toggle} /><IconButton n="out" label="Sign out" onClick={onOut} /></div>
        </aside>
        <div className="staff-main">
          <OutboxBar />
          {s.blocked && <p className="blocked" role="alert">{s.blocked} Guests cannot order until it is back on. Your data is safe. {me.role === 'owner' && <><a href="/app/billing">See your invoices</a> or </>}<a href="/#talk">{me.role === 'owner' ? 'talk to us' : 'Talk to us'}</a></p>}
          <Suspense fallback={<Spinner />}><Routes>
            <Route index element={BOSS.includes(me.role) ? <Overview /> : <Navigate to={nav[0].to} replace />} />
            {HALL.includes(me.role) && <><Route path="floor" element={<Floor />} /><Route path="bookings" element={<Bookings />} /><Route path="takeaway" element={<Takeaways />} /><Route path="cards" element={<Cards />} /><Route path="scan" element={<Scan />} /></>}
            {ALL.includes(me.role) && <Route path="kitchen" element={<Kitchen />} />}{me.role === 'driver' && <Route path="deliveries" element={<Driver />} />}<Route path="shifts" element={<Shifts />} />
            {(BOSS.includes(me.role) || me.role === 'kitchen') && <Route path="stock" element={<StockPage />} />}
            {BOSS.includes(me.role) && <><Route path="ask" element={<AskPage />} /><Route path="tomorrow" element={<Tomorrow />} /><Route path="menu" element={<MenuAdmin />} /><Route path="profit" element={<Profit />} /><Route path="languages" element={<Languages />} /><Route path="customers" element={<Customers />} /><Route path="replay" element={<Replay />} /><Route path="hall" element={<HallPage />} /><Route path="codes" element={<Codes />} /><Route path="website" element={<WebsitePage />} /></>}
            {me.role === 'owner' && <><Route path="team" element={<Team />} /><Route path="branches" element={<Branches />} /><Route path="billing" element={<BillingPage />} /><Route path="settings" element={<SettingsPage />} /></>}
            <Route path="*" element={<Problem title="Not available" text="Your login does not have access to this page."><Button kind="main" onClick={() => history.back()}>Go back</Button></Problem>} />
          </Routes></Suspense>
        </div>
        <nav className="tabbar" aria-label="Main">{small.map(n => link(n))}<button type="button" onClick={() => setMore(true)}><Icon n="more" size={22} /><span>More</span>{nav.some(n => !small.includes(n) && badge[n.to] > 0) && <em aria-label="Something is waiting">{badge['/app/takeaway']}</em>}</button></nav>
        <Sheet open={more} onClose={() => setMore(false)} title={s.restaurant.name}><div className="more-list">{pick}{nav.filter(n => !small.includes(n)).map((n, i, l) => [heads(n, i, l), link(n, () => setMore(false))])}<button type="button" onClick={toggle}><Icon n={sound ? 'sound' : 'mute'} size={22} />{sound ? 'Sound is on' : 'Sound is off'}</button><button type="button" onClick={() => { setMore(false); setBell(true) }}><Icon n="bell" size={22} />Alerts on this phone</button><button type="button" onClick={onOut}><Icon n="out" size={22} />Sign out {me.name}</button></div></Sheet>
        <Alerts open={bell} onClose={() => setBell(false)} role={me.role} />
      </div>
    </StaffCtx>
  )
}
export function Page({ title, actions, children, fill }: { title: string; actions?: ReactNode; children: ReactNode; fill?: boolean }) {
  usePageTitle(title)
  return <main className={`s-page ${fill ? 'fill' : ''}`}><header className="s-head"><h1>{title}</h1>{actions && <div className="row wrap">{actions}</div>}</header>{children}</main>
}
