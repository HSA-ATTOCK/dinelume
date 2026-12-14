import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import type { CallKind, GuestState, Menu, PublicRestaurant } from '../../shared/types.ts'
import { BRAND } from '../../shared/config.ts'
import { money } from '../../shared/money.ts'
import { api, useLive } from '../lib/api.ts'
import { brandVars } from '../lib/color.ts'
import { MAKER } from '../lib/own.ts'
import { chime } from '../lib/sound.ts'
import { LangPick, LangProvider, say, useLang } from '../lib/lang.tsx'
import type { Word } from '../lib/words.ts'
import { Icon, type IconName } from '../lib/icons.tsx'
import { Avatar, Button, Field, Problem, Sheet, Spinner, useAct, usePageTitle, useToast } from '../lib/ui.tsx'
import { MenuTab } from './MenuTab.tsx'
import { CartSheet, OrderTab } from './OrderTab.tsx'
import { PlayTab, Rewards } from './PlayTab.tsx'
import { BillTab, Finished } from './BillTab.tsx'
import { keepUsual, usualOf } from './usual.ts'
import './guest.css'

interface TableInfo { restaurant: PublicRestaurant; label: string; seats: number; blocked: boolean; joined: boolean; diners: { name: string; color: string }[] }
export default function Guest() {
  const { qr } = useParams(), [info, setInfo] = useState<TableInfo | null>(null), [bad, setBad] = useState(''), [old, setOld] = useState(false)
  const load = useCallback(() => api<TableInfo>('/table/' + qr).then(setInfo, e => setBad(e.message)), [qr])
  useEffect(() => { void load() }, [load])
  if (bad) return <Problem title="This code did not work" text={bad}><Button kind="main" onClick={() => { setBad(''); void load() }}>Try again</Button></Problem>
  if (!info) return <div style={{ height: '100dvh' }}><Spinner text={say('Finding your table')} /></div>
  return <LangProvider langs={info.restaurant.langs}>{info.joined || old ? <Seated onLeave={() => { setOld(false); setInfo(null); void load() }} /> : <Join info={info} qr={qr!} onJoin={load} onOld={() => setOld(true)} />}</LangProvider>
}

function Join({ info, qr, onJoin, onOld }: { info: TableInfo; qr: string; onJoin: () => void; onOld: () => void }) {
  usePageTitle(`${info.restaurant.name}, table ${info.label}`)
  const { t } = useLang(), [name, setName] = useState(''), { act, busy } = useAct(), [past, setPast] = useState(false)
  useEffect(() => { api<GuestState>('/guest/state').then(s => setPast(!s.open && s.restaurant.slug === info.restaurant.slug), () => {}) }, [info])
  const sit = (e: FormEvent) => { e.preventDefault(); void act(async () => { await api(`/table/${qr}/join`, { name }); onJoin() }) }
  const spots = Math.max(info.seats, info.diners.length + 1)
  return (
    <main className="join" style={brandVars(info.restaurant.color)}>
      <div className="join-lang"><LangPick /></div>
      <div className="join-table" aria-hidden="true">
        <motion.div className="join-disc" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 18 }}><span>{info.label}</span></motion.div>
        {Array.from({ length: spots }, (_, i) => {
          const a = (i / spots) * Math.PI * 2 + Math.PI / 2, d = info.diners[i], mine = i === info.diners.length && name.trim()
          return <motion.div key={i} className={`join-seat ${d || mine ? 'on' : ''}`} style={{ left: `${50 + Math.cos(a) * 42}%`, top: `${50 + Math.sin(a) * 42}%` }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15 + i * 0.05, type: 'spring', damping: 14 }}>{d ? <Avatar name={d.name} color={d.color} size={58} /> : mine ? <Avatar name={mine} color={info.restaurant.color} size={58} /> : null}</motion.div>
        })}
      </div>
      <div className="join-form">
        {info.restaurant.logo && <img src={info.restaurant.logo} alt="" className="join-logo" />}
        <h1>{info.restaurant.name}</h1>
        <p>{info.diners.length ? t('Already at table {n}: {who}. Join them.', { n: info.label, who: info.diners.map(d => d.name).join(', ') }) : t('Table {n} is ready for you.', { n: info.label })}</p>
        {info.blocked ? <p className="notice">{t('Ordering from your phone is off right now. Please ask a waiter.')}</p> : <form onSubmit={sit} className="fields">
          <Field label={t('What should we call you?')}><input value={name} onChange={e => setName(e.target.value)} required maxLength={24} autoComplete="given-name" enterKeyHint="go" /></Field>
          <Button type="submit" kind="main" wide disabled={busy || !name.trim()}>{t('Sit down')}</Button>
        </form>}
        {past && <Button kind="ghost" wide icon="bill" onClick={onOld}>{t('See your last receipt')}</Button>}
        <small>Powered by <a href={MAKER}>{BRAND}</a></small>
      </div>
    </main>
  )
}

const TABS: [Tab, IconName, Word][] = [['menu', 'book', 'Menu'], ['order', 'fire', 'Order'], ['play', 'game', 'Play'], ['bill', 'bill', 'Bill']]
export type Tab = 'menu' | 'order' | 'play' | 'bill'
function Seated({ onLeave }: { onLeave: () => void }) {
  const toast = useToast(), { t } = useLang()
  const { state: s, menu, error, online } = useLive<GuestState, Menu>('/guest', k => { if (k === 'ready') { chime('ready'); toast('Something is ready. It is on its way to you.') } })
  const [tab, setTab] = useState<Tab>('menu'), [cart, setCart] = useState(false), [call, setCall] = useState(false)
  usePageTitle(s ? `${s.restaurant.name}, table ${s.tableLabel}` : '')
  if (error?.status === 401) return <Problem title={t('You are not seated yet')} text={t('Scan the code on your table to start.')}><Button kind="main" onClick={onLeave}>{t('Start again')}</Button></Problem>
  if (!s || !menu) return <div style={{ height: '100dvh' }}>{online ? <Spinner text={t('Setting your table')} /> : <Spinner text={t('Waiting for a connection')} />}</div>
  const style = brandVars(s.restaurant.color)
  if (!s.open) return <div className="guest light" style={style}><Finished s={s} menu={menu} onAgain={onLeave} /></div>
  const count = s.cart.reduce((n, c) => n + c.qty, 0), total = s.cart.reduce((n, c) => n + c.qty * c.price, 0), dark = tab === 'order' || tab === 'play'
  const cooking = s.visit.orders.some(o => o.status === 'placed' || (o.status === 'accepted' && o.items.some(i => i.status === 'cooking' || i.status === 'ready')))
  const asked = s.calls[0]
  return (
    <div className={`guest ${dark ? '' : 'light'}`} style={style}>
      {!online && <div className="offline" role="status">{t('Reconnecting')}</div>}
      <header className="guest-head">
        <div className="grow"><b className="guest-name">{s.restaurant.name}</b><span className="dim">{t('Table {n}', { n: s.tableLabel })}</span></div>
        <LangPick />
        <div className="faces">{s.visit.diners.slice(0, 4).map(d => <Avatar key={d.id} name={d.name} color={d.color} size={34} />)}{s.visit.diners.length > 4 && <span className="more">+{s.visit.diners.length - 4}</span>}</div>
        <button type="button" className={`call-btn ${asked ? 'on' : ''}`} onClick={() => setCall(true)}><Icon n="bell" /><span>{t(asked ? (asked.assignedName ? 'Coming' : 'Called') : 'Call')}</span></button>
      </header>
      <main className="guest-main">
        {tab === 'menu' && <>{s.rewards.redeemable && <Rewards s={s} menu={menu} brief />}<MenuTab menu={menu} slug={s.restaurant.slug} ask={s.restaurant.waiter && '/guest/ask'} cur={s.restaurant.currency} happy={s.happy} usual={s.cart.some(c => c.dinerId === s.me.id) ? [] : usualOf(s.restaurant.slug, s.visit.id, menu)} count={id => s.cart.filter(c => c.dishId === id).reduce((n, c) => n + c.qty, 0)} onAdd={async list => { for (const { dish, ...a } of list) await api('/guest/cart', { ...a, dishId: dish.id }) }} /></>}
        {tab === 'order' && <OrderTab s={s} menu={menu} onMenu={() => setTab('menu')} onPlay={() => setTab('play')} />}
        {tab === 'play' && <PlayTab s={s} menu={menu} />}
        {tab === 'bill' && <BillTab s={s} menu={menu} onMenu={() => setTab('menu')} />}
      </main>
      <div className="guest-dock">
        <AnimatePresence>{count > 0 && <motion.button type="button" className="cart-bar" onClick={() => setCart(true)} initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', damping: 24, stiffness: 300 }}><motion.b key={count} initial={{ scale: 1.6 }} animate={{ scale: 1 }}>{count}</motion.b><span>{t('See your order')}</span><strong className="num">{money(total, s.restaurant.currency)}</strong></motion.button>}</AnimatePresence>
        <nav aria-label="Main">{TABS.map(([k, i, n]) => <button type="button" key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); scrollTo(0, 0) }}>{tab === k && <motion.i layoutId="tab" className="tab-lamp" />}<Icon n={i} size={23} /><span>{t(n)}</span>{k === 'order' && cooking && <em aria-label="In progress" />}</button>)}</nav>
      </div>
      <CartSheet open={cart} onClose={() => setCart(false)} s={s} menu={menu} onSent={() => { keepUsual(s.restaurant.slug, s.visit.id, s.cart.filter(c => c.dinerId === s.me.id)); setCart(false); setTab('order'); scrollTo(0, 0) }} />
      <CallSheet open={call} onClose={() => setCall(false)} s={s} />
    </div>
  )
}

const ASK: [CallKind, IconName, Word][] = [['waiter', 'user', 'A waiter'], ['water', 'water', 'Water'], ['napkins', 'napkin', 'Napkins'], ['bill', 'bill', 'The bill']]
function CallSheet({ open, onClose, s }: { open: boolean; onClose: () => void; s: GuestState }) {
  const { act, busy } = useAct(), { t } = useLang(), c = s.calls[0]
  return <Sheet open={open} onClose={onClose} title={c ? (c.assignedName ? t('{name} is on the way', { name: c.assignedName }) : t('We told the staff')) : t('Need something?')}>
    <div className="call">
      <div className={`call-bell ${c ? 'on' : ''}`}><i /><i /><Icon n={c?.assignedName ? 'user' : 'bell'} size={58} /></div>
      {c ? <><p className="dim">{t('You asked for: {what}', { what: s.calls.map(x => t(ASK.find(a => a[0] === x.kind)![2])).join(', ') })}</p><Button kind="ghost" disabled={busy} onClick={() => act(() => api('/guest/call/cancel', {}))}>{t('Never mind')}</Button></> : null}
      <div className="call-kinds">{ASK.map(([k, i, n]) => <button type="button" key={k} disabled={busy || s.calls.some(x => x.kind === k)} onClick={() => act(() => api('/guest/call', { kind: k }))}><Icon n={i} size={26} />{t(n)}</button>)}</div>
    </div>
  </Sheet>
}
