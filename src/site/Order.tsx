import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import type { Pickup, TakeawayPage } from '../../shared/types.ts'
import { offer } from '../../shared/hours.ts'
import { money } from '../../shared/money.ts'
import { dayIn, mmss, timeIn } from '../../shared/time.ts'
import { MenuTab, type Adding } from '../guest/MenuTab.tsx'
import { OnGoogle } from '../guest/BillTab.tsx'
import { STATE } from '../guest/OrderTab.tsx'
import { keepUsual, read, usualOf, write, type Line } from '../guest/usual.ts'
import { api, useNow } from '../lib/api.ts'
import { brandVars } from '../lib/color.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { Icon } from '../lib/icons.tsx'
import { LangPick, LangProvider, say, useLang } from '../lib/lang.tsx'
import type { Word } from '../lib/words.ts'
import { chime } from '../lib/sound.ts'
import { Button, Empty, Field, Problem, Segments, Sheet, Spinner, Stepper, Switch, useAct, usePageTitle } from '../lib/ui.tsx'
import '../guest/guest.css'
import './order.css'

/** Order ahead from a restaurant's website, to collect or to have it brought. */
export default function Order() {
  const { slug = '' } = useParams(), [p, setP] = useState<TakeawayPage | null>(null), [bad, setBad] = useState('')
  const load = useCallback(() => api<TakeawayPage>('/takeaway/' + slug).then(setP, e => setBad(e.message)), [slug])
  useEffect(() => { void load() }, [load])
  // Prices and collection times move on by themselves while the page is open.
  useEffect(() => { if (!p) return; const t = setTimeout(load, Math.min(300e3, Math.max(1000, p.refreshAt - p.now + 400))); return () => clearTimeout(t) }, [p, load])
  if (!p) return bad ? <Problem title={say('We could not open this page')} text={bad} /> : <div style={{ height: '100dvh' }}><Spinner /></div>
  return <LangProvider langs={p.restaurant.langs}><Shop p={p} slug={slug} reload={load} /></LangProvider>
}

function Shop({ p, slug, reload }: { p: TakeawayPage; slug: string; reload: () => Promise<void> }) {
  const r = p.restaurant, cur = r.currency, key = 'away:' + slug, { t, any } = useLang()
  const [lines, setLines] = useState<Line[]>(() => read<Line[]>(key, [])), [open, setOpen] = useState(false)
  useEffect(() => write(key, lines), [key, lines])
  usePageTitle(r.name)
  if (p.reason) return <Problem title={r.name} text={any(p.reason)}><Link className="btn btn-main" to={'/book/' + slug}>Book a table</Link></Problem>
  // Dishes that left the menu since the guest was last here drop out of the order.
  const cart = lines.flatMap((l, i) => { const d = p.menu.dishes.find(x => x.id === l.dishId); return d ? [{ ...l, i, d, price: offer(p.happy, d.categoryId, d.sizes.find(z => z.name === l.size)?.price ?? d.price) }] : [] })
  const count = cart.reduce((n, l) => n + l.qty, 0), total = cart.reduce((n, l) => n + l.qty * l.price, 0)
  const add = async (list: Adding[]) => setLines(ls => list.reduce((all, a) => {
    const same = all.findIndex(l => l.dishId === a.dish.id && l.size === a.size && l.note === a.note)
    return same < 0 ? [...all, { dishId: a.dish.id, size: a.size, qty: a.qty, note: a.note }] : all.map((l, i) => i === same ? { ...l, qty: Math.min(50, l.qty + a.qty) } : l)
  }, ls))
  return <div className="guest light away" style={brandVars(r.color)}>
    <header className="guest-head"><div className="grow"><b className="guest-name">{r.name}</b><span className="dim">{t(p.delivery ? (p.collect ? 'Takeaway and delivery' : 'Delivery') : 'Order to collect')}</span></div><LangPick /></header>
    <main className="guest-main">
      <p className="away-when"><Icon n="bag" size={24} />{p.asapAt ? t(p.collect ? 'Ready in about {n} minutes' : 'With you in about {n} minutes', { n: Math.round((p.asapAt - p.now) / 60e3) + (p.collect ? 0 : p.delivery?.drive ?? 0) }) : t('Closed right now. Choose a later time when you order.')}</p>
      <MenuTab menu={p.menu} slug={slug} ask={r.waiter && `/takeaway/${slug}/ask`} cur={cur} happy={p.happy} away usual={cart.length ? [] : usualOf(slug, '', p.menu)} count={id => cart.filter(l => l.dishId === id).reduce((n, l) => n + l.qty, 0)} onAdd={add} />
    </main>
    <div className="guest-dock"><AnimatePresence>{count > 0 && <motion.button type="button" className="cart-bar" onClick={() => setOpen(true)} initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', damping: 24, stiffness: 300 }}><motion.b key={count} initial={{ scale: 1.6 }} animate={{ scale: 1 }}>{count}</motion.b><span>{t('See your order')}</span><strong className="num">{money(total, cur)}</strong></motion.button>}</AnimatePresence></div>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('Your order')}>{cart.length ? <Checkout p={p} slug={slug} cart={cart} total={total} reload={reload} onQty={(i, qty) => setLines(ls => qty ? ls.map((l, k) => k === i ? { ...l, qty } : l) : ls.filter((_, k) => k !== i))} onDone={() => write(key, [])} /> : <Empty icon="bag" title={t('Nothing here yet')} text={t('Add a dish and it shows up here.')} />}</Sheet>
  </div>
}

type CartLine = Line & { i: number; d: TakeawayPage['menu']['dishes'][number]; price: number }
function Checkout({ p, slug, cart, total, reload, onQty, onDone }: { p: TakeawayPage; slug: string; cart: CartLine[]; total: number; reload: () => Promise<void>; onQty: (i: number, n: number) => void; onDone: () => void }) {
  const go = useNavigate(), { t, any, name, lang } = useLang(), { act, busy } = useAct(), cur = p.restaurant.currency
  const [who, setWho] = useState(() => ({ name: '', phone: '', email: '', address: '', area: '', ...read<object>('away:me', {}) })), [collect, setCollect] = useState(true), [door, setDoor] = useState(!p.collect)
  const bring = door && p.delivery ? p.delivery : p.collect ? null : p.delivery, area = bring?.areas.find(a => a.name === who.area) ?? (bring?.areas.length === 1 ? bring.areas[0] : undefined), days = bring ? bring.days : p.days, fee = area?.fee ?? 0, short = !!area && total < area.min
  const [when, setWhen] = useState<'asap' | 'later'>(p.asapAt ? 'asap' : 'later'), [date, setDate] = useState(p.days[0]?.date ?? ''), [time, setTime] = useState('')
  const mode = p.asapAt ? when : 'later', day = days.find(d => d.date === date) ?? days[0], at = day?.times.includes(time) ? time : day?.times[0], gone = cart.some(l => l.d.soldOut), tax = Math.round(total * p.taxPct / 100)
  const label = (d: string) => new Intl.DateTimeFormat(`${lang === 'en' ? 'en-GB' : lang}-u-nu-latn-ca-gregory`, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00Z'))
  const send = (e: FormEvent) => {
    e.preventDefault()
    void act(async () => {
      const { code } = await api('/takeaway/' + slug, { name: who.name, phone: who.phone, email: who.email, bring: bring && area ? { address: who.address, area: area.name } : null, collect: collect && !!p.reward, pickup: mode === 'asap' ? null : { date: day?.date, time: at }, items: cart.map(l => ({ dishId: l.dishId, size: l.size, qty: l.qty, note: l.note })) })
      write('away:me', who); keepUsual(slug, code, cart); onDone(); go('/pickup/' + code)
    }).then(ok => { if (!ok) void reload() })
  }
  return <form className="stack" onSubmit={send}>
    <ul className="cart-person">{cart.map(l => <li key={l.i}><span className="cart-art"><DishPic dish={l.d} /></span><span className="grow"><b>{name(l.d)}</b><small className="dim">{[l.size && any(l.size), l.note].filter(Boolean).join(', ')}</small>{l.d.soldOut ? <small className="sold">{t('Sold out, please remove')}</small> : <span className="num">{money(l.price * l.qty, cur)}</span>}</span><Stepper label={`${t('How many')} ${name(l.d)}`} min={0} value={l.qty} onChange={n => onQty(l.i, n)} /></li>)}</ul>
    <dl className="lines"><div><dt>{t('Subtotal')}</dt><dd>{money(total, cur)}</dd></div>{tax > 0 && <div><dt>{t('Tax')}</dt><dd>{money(tax, cur)}</dd></div>}{area && <div><dt>{t('Delivery')}</dt><dd>{fee ? money(fee, cur) : t('Free')}</dd></div>}<div className="rule total"><dt>{t('Total')}</dt><dd>{money(total + tax + fee, cur)}</dd></div></dl>
    {p.delivery && <fieldset className="away-time"><legend>{t(p.collect ? 'How do you want it?' : 'Delivery')}</legend>
      {p.collect && <Segments label={t('How do you want it?')} value={bring ? 'bring' : 'collect'} onChange={v => setDoor(v === 'bring')} options={[['collect', t('I will collect it')], ['bring', t('Bring it to me')]]} />}
      {bring && <>
        <Field label={t('Area')}><select required value={area?.name ?? ''} onChange={e => setWho({ ...who, area: e.target.value })}><option value="" disabled>{t('Choose your area')}</option>{bring.areas.map(a => <option key={a.name} value={a.name}>{a.name}, {a.fee ? money(a.fee, cur) : t('Free')}</option>)}</select></Field>
        {short && <p className="sold" role="status">{t('Deliveries to {area} start at {x}. Add a little more.', { area: area!.name, x: money(area!.min, cur) })}</p>}
        <Field label={t('Address')} hint={t('Street, house number, floor and anything that helps the driver.')}><textarea dir="auto" required minLength={5} maxLength={200} rows={2} autoComplete="street-address" value={who.address} onChange={e => setWho({ ...who, address: e.target.value })} /></Field>
      </>}
    </fieldset>}
    <fieldset className="away-time"><legend>{t(bring ? 'When should we bring it?' : 'When will you collect it?')}</legend>
      {p.asapAt && days.length > 0 && <Segments label={t(bring ? 'When should we bring it?' : 'When will you collect it?')} value={mode} onChange={setWhen} options={[['asap', t('As soon as possible')], ['later', t('Later')]]} />}
      {mode === 'asap' && p.asapAt && <p className="dim">{t(bring ? 'With you in about {n} minutes' : 'Ready in about {n} minutes', { n: Math.round((p.asapAt - p.now) / 60e3) + (bring?.drive ?? 0) })}</p>}
      {mode === 'later' && day && <div className="row"><Field label={t('Day')}><select value={day.date} onChange={e => setDate(e.target.value)}>{days.map(d => <option key={d.date} value={d.date}>{label(d.date)}</option>)}</select></Field><Field label={t('Time')}><select value={at} onChange={e => setTime(e.target.value)}>{day.times.map(x => <option key={x}>{x}</option>)}</select></Field></div>}
    </fieldset>
    <Field label={t('Name')}><input required maxLength={40} autoComplete="given-name" value={who.name} onChange={e => setWho({ ...who, name: e.target.value })} /></Field>
    <Field label={t('Phone number')} hint={t('So the restaurant can reach you about this order.')}><input type="tel" dir="ltr" required minLength={7} autoComplete="tel" value={who.phone} onChange={e => setWho({ ...who, phone: e.target.value })} /></Field>
    {p.restaurant.emails && <Field label={t('Email (optional)')} hint={t('We email you when it is confirmed and when it is ready.')}><input type="email" dir="ltr" maxLength={120} autoComplete="email" value={who.email} onChange={e => setWho({ ...who, email: e.target.value })} /></Field>}
    {p.reward && <Switch on={collect} onChange={setCollect} label={t('Collect rewards with this number')} />}
    <p className="dim">{t(bring ? 'You pay the driver at the door.' : 'You pay at the restaurant when you collect.')}</p>
    <div className="sheet-foot"><Button type="submit" kind="main" icon="bag" className="grow" disabled={busy || gone || short || (mode === 'later' && !at)}>{t('Place the order')}</Button></div>
  </form>
}

/** The guest's own page for one takeaway order. It follows the kitchen by itself. */
export function PickupPage() {
  const { code } = useParams(), [p, set] = useState<Pickup | null>(null), [bad, setBad] = useState('')
  const load = useCallback(() => api<Pickup>('/pickup/' + code).then(set, e => { if (e.status) setBad(e.message) }), [code])
  useEffect(() => {
    void load()
    const es = new EventSource(`/api/pickup/${code}/live`); es.onmessage = () => void load()
    const t = setInterval(load, 30000), wake = () => { if (!document.hidden) void load() }; document.addEventListener('visibilitychange', wake)
    return () => { es.close(); clearInterval(t); document.removeEventListener('visibilitychange', wake) }
  }, [code, load])
  if (bad) return <Problem title={say('We could not open this page')} text={bad} />
  if (!p) return <div style={{ height: '100dvh' }}><Spinner /></div>
  return <LangProvider langs={p.restaurant.langs}><Follow p={p} code={code!} reload={load} /></LangProvider>
}

const STEPS: [string, Word][] = [['sent', 'Sent'], ['cooking', 'Cooking'], ['ready', 'Ready']], ROAD: typeof STEPS = [...STEPS, ['gone', 'On the way']]
function Follow({ p, code, reload }: { p: Pickup; code: string; reload: () => Promise<void> }) {
  const { t, any, name, lang } = useLang(), now = useNow(), { act, busy } = useAct(), [sure, setSure] = useState(false), was = useRef(p.status), r = p.restaurant, to = p.delivery, steps = to ? ROAD : STEPS
  const later = p.status === 'cooking' && p.startsAt! > now, ended = p.status === 'declined' || p.status === 'cancelled', left = p.order.dueAt ? p.order.dueAt - now : 0
  useEffect(() => { if (p.status !== was.current && p.status === (p.delivery ? 'gone' : 'ready')) { chime('ready'); navigator.vibrate?.([250, 120, 250]) } was.current = p.status }, [p.status])
  const title: Word = p.status === 'sent' ? 'We sent your order' : later ? 'Confirmed' : p.status === 'cooking' ? (left > 0 ? 'Your food is cooking' : 'Any minute now') : p.status === 'ready' ? 'Your order is ready' : p.status === 'gone' ? 'Your order is on the way' : p.status === 'collected' ? (to ? 'Delivered. Enjoy!' : 'Collected. Enjoy!') : p.status === 'declined' ? 'The restaurant could not take this order' : 'You cancelled this order'
  const at = timeIn(p.pickupAt, p.tz), day = dayIn(p.pickupAt, p.tz) === dayIn(now, p.tz) ? '' : new Intl.DateTimeFormat(`${lang === 'en' ? 'en-GB' : lang}-u-nu-latn-ca-gregory`, { weekday: 'long', day: 'numeric', month: 'long', timeZone: p.tz }).format(p.pickupAt)
  usePageTitle(t(title))
  return <div className="guest away" style={brandVars(r.color)}>
    <header className="guest-head"><div className="grow"><b className="guest-name">{r.name}</b><span className="dim">{t('Order {n}', { n: p.number })}</span></div><LangPick /></header>
    <main className="pickup">
      <div className={`bag bag-${ended ? 'off' : later ? 'sent' : p.status}`} aria-hidden="true"><i /><motion.div key={p.status} initial={{ y: -14, rotate: -3 }} animate={{ y: 0, rotate: 0 }} transition={{ type: 'spring', damping: 8, stiffness: 190 }}><span className="num">{p.number}</span><small>{p.name}</small></motion.div></div>
      <div role="status" className="pickup-say"><h1>{t(title)}</h1><p>{p.status === 'sent' ? t('The restaurant will confirm it in a moment.') : later ? t('We start cooking at {time} so it is fresh.', { time: timeIn(p.startsAt!, p.tz) }) : p.status === 'gone' ? (to?.driver ? t('{name} is bringing it.', { name: to.driver }) : null) : p.status === 'ready' ? (to ? t('It leaves for you in a moment.') : t('Show order number {n} at the counter.', { n: p.number })) : p.status === 'declined' ? t('You have not paid anything. Call them or order again.') : null}</p></div>
      {p.status === 'cooking' && !later && left > 0 && <b className="pickup-time num" role="timer">{mmss(left)}</b>}
      {!ended && p.status !== 'collected' && <>
        <ol className="steps3" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>{steps.map(([k, w], i) => { const on = (later ? 0 : steps.findIndex(x => x[0] === p.status)) >= i; return <li key={k} className={on ? 'on' : ''}><i />{t(w)}</li> })}</ol>
        {(to || !p.asap || p.status === 'sent') && <p className="pickup-at"><Icon n="clock" size={20} />{t(to ? 'Arrives around {time}' : 'Collect at {time}', { time: at })}{day && `, ${day}`}</p>}
        {to && <p className="pickup-at"><Icon n="map" size={20} /><bdi>{to.address}</bdi></p>}
        {to ? <p className="dim">{t('Keep this page open. It follows your order by itself.')}</p> : p.status !== 'ready' && <p className="dim">{t('Keep this page open. It changes by itself when your order is ready.')}</p>}</>}
      <div className="paper"><dl className="lines">{p.order.items.filter(i => i.status !== 'cancelled').map(i => <div key={i.id}><dt>{name({ name: i.name, tr: p.tr[i.dishId] })}{i.size && `, ${any(i.size)}`} <span className="num">× {i.qty}</span>{p.status === 'cooking' && !later && <small className={'st-' + i.status}> {t(STATE[i.status])}</small>}</dt><dd>{money(i.price * i.qty, r.currency)}</dd></div>)}{p.bill.discount > 0 && <div><dt>{t('Discount')}</dt><dd>−{money(p.bill.discount, r.currency)}</dd></div>}{p.bill.tax > 0 && <div className="rule"><dt>{t('Tax')}</dt><dd>{money(p.bill.tax, r.currency)}</dd></div>}{p.bill.fee > 0 && <div><dt>{t('Delivery')}</dt><dd>{money(p.bill.fee, r.currency)}</dd></div>}<div className="rule total"><dt>{t('Total')}</dt><dd>{money(ended ? 0 : p.bill.total, r.currency)}</dd></div></dl></div>
      {!ended && p.status !== 'collected' && <p className="dim">{t(to ? 'You pay the driver at the door.' : 'You pay at the restaurant when you collect.')}</p>}
      {p.status === 'collected' && <OnGoogle url={r.google} />}
      <div className="pickup-go">{r.address && !to && !ended && p.status !== 'collected' && <a className="btn btn-soft" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${r.address}`)}`}><Icon n="map" />{t('Open in Maps')}</a>}{r.phone && p.status !== 'collected' && <a className="btn btn-soft" href={'tel:' + r.phone.replace(/[^\d+]/g, '')}><Icon n="phone" />{t('Call the restaurant')}</a>}{(ended || p.status === 'collected') && <Link className="btn btn-main" to={'/order/' + r.slug}>{t('Order again')}</Link>}</div>
      {p.status === 'sent' && (sure ? <div className="pickup-go"><Button onClick={() => setSure(false)}>{t('Keep it')}</Button><Button kind="danger" disabled={busy} onClick={() => act(() => api(`/pickup/${code}/cancel`, {})).then(reload)}>{t('Yes, cancel')}</Button></div> : <Button kind="ghost" onClick={() => setSure(true)}>{t('Cancel the order')}</Button>)}
    </main>
  </div>
}
