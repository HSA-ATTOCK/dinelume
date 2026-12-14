import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { motion } from 'motion/react'
import QRCode from 'qrcode'
import type { Dish, LoyaltyCard, LoyaltyJoin, PublicRestaurant } from '../../shared/types.ts'
import { read, write } from '../guest/usual.ts'
import { api, type ApiError } from '../lib/api.ts'
import { brandVars } from '../lib/color.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { Icon } from '../lib/icons.tsx'
import { LangPick, LangProvider, say, useLang } from '../lib/lang.tsx'
import { chime } from '../lib/sound.ts'
import { Button, Field, Problem, Spinner, Switch, useAct, usePageTitle } from '../lib/ui.tsx'
import './card.css'

const KEY = (slug: string) => 'card:' + slug
/** The address of this phone's own card at a restaurant, if it has one. */
export const ownCard = (slug: string) => read<string | null>(KEY(slug), null)
export const keepCard = (slug: string, card: string) => write(KEY(slug), card)

type Face = { r: PublicRestaurant; mode: 'points' | 'visits'; have: number; need: number; dish: Dish | null; who?: string }
/** The card itself. A stamp is a small plate of the dish the guest is collecting for. */
export function CardFace({ r, mode, have, need, dish, who }: Face) {
  const { t, name } = useLang(), free = dish ? name(dish) : '', full = have >= need, left = need - have, stamps = mode === 'visits'
  // Rows that come out even, or nearly so.
  const cols = [5, 4, 6].find(c => need >= c && need % c === 0) ?? [5, 4, 6].find(c => need >= c && need % c === c - 1) ?? 5
  return <section className={`l-card ${full ? 'full' : ''}`}>
    <header>{r.logo && <img src={r.logo} alt="" />}<b>{r.name}</b>{who && <span><bdi>{who}</bdi></span>}</header>
    {stamps ? <ol style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} aria-label={t('{n} of {all} stamps', { n: Math.min(have, need), all: need })}>{Array.from({ length: need }, (_, i) => <li key={i}>{i < have ? <motion.i initial={{ scale: 2.4, opacity: 0, rotate: 30 }} animate={{ scale: 1, opacity: 1, rotate: i % 2 ? 9 : -12 }} transition={{ delay: 0.15 + Math.min(i, 8) * 0.05, type: 'spring', damping: 14, stiffness: 300 }}>{dish && <DishPic dish={dish} />}</motion.i> : <span className="num">{i + 1}</span>}</li>)}</ol>
      : <div className="l-points"><strong className="num">{have}</strong><div role="progressbar" aria-valuenow={have} aria-valuemin={0} aria-valuemax={need} aria-label={t('Points')}><motion.i initial={{ width: 0 }} animate={{ width: `${Math.min(1, have / need) * 100}%` }} transition={{ duration: 0.9 }} /></div><span className="num">{need}</span></div>}
    <footer>{dish && <i><DishPic dish={dish} /></i>}<h1>{!dish ? t('This restaurant has no rewards right now.') : full ? t('Your free {dish} is ready', { dish: free }) : !who ? t(stamps ? 'A free {dish} for {n} stamps' : 'A free {dish} for {n} points', { dish: free, n: need }) : t(!stamps ? '{n} points to a free {dish}' : left === 1 ? 'One more visit to a free {dish}' : '{n} more visits to a free {dish}', { n: left, dish: free })}</h1></footer>
  </section>
}

/** Opened by the code on the counter. */
export default function JoinCard() {
  const { slug = '' } = useParams(), go = useNavigate(), [i, set] = useState<LoyaltyJoin | null>(null), [bad, setBad] = useState('')
  useEffect(() => {
    // Whoever scans the counter code again gets the card they have.
    const had = ownCard(slug), fresh = () => api<LoyaltyJoin>('/loyalty/' + slug).then(set, e => setBad(e.message))
    if (had) api('/card/' + had).then(() => go('/c/' + had, { replace: true }), (e: ApiError) => e.status ? fresh() : go('/c/' + had, { replace: true })); else void fresh()
  }, [slug, go])
  if (bad) return <Problem title={say('We could not open this page')} text={bad} />
  if (!i) return <div style={{ height: '100dvh' }}><Spinner /></div>
  return <LangProvider langs={i.restaurant.langs}><Join i={i} slug={slug} onCard={c => { keepCard(slug, c); go('/c/' + c, { replace: true }) }} /></LangProvider>
}
function Join({ i, slug, onCard }: { i: LoyaltyJoin; slug: string; onCard: (card: string) => void }) {
  const r = i.restaurant, { t, any } = useLang(), { act, busy } = useAct(), [f, setF] = useState(() => ({ name: '', phone: '', email: '', news: false, ...read<object>('card:me', {}) })), [known, setKnown] = useState(false)
  usePageTitle(`${t('Loyalty card')}, ${r.name}`)
  if (i.reason) return <Problem title={r.name} text={any(i.reason)} />
  const join = (e: FormEvent) => { e.preventDefault(); void act(async () => {
    try { const { card } = await api('/loyalty/' + slug, f); write('card:me', { name: f.name, phone: f.phone }); onCard(card) } catch (x) { if ((x as ApiError).status === 409) setKnown(true); else throw x }
  }) }
  return <main className="l-page" style={brandVars(r.color)}>
    <div className="l-lang"><LangPick /></div>
    <CardFace r={r} mode={i.mode} have={0} need={i.need} dish={i.dish} />
    {known ? <div className="l-note stack" role="status"><h2>{t('You already have a card')}</h2><p>{t('This number already has a card. Show this page at the counter, and the staff will open your card.')}</p><p className="l-phone num" dir="ltr">{f.phone}</p><Button onClick={() => setKnown(false)}>{t('Use another number')}</Button></div>
      : <form className="fields l-form" onSubmit={join}>
        <Field label={t('Name')}><input required maxLength={40} autoComplete="given-name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('Phone number')} hint={t('Used only for your rewards at this restaurant.')}><input type="tel" dir="ltr" required minLength={7} maxLength={30} autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
        <Button type="submit" kind="main" wide disabled={busy}>{t('Get my card')}</Button>
      </form>}
  </main>
}

interface Install extends Event { prompt: () => Promise<unknown> }
/** The guest's own card. It changes by itself when staff add a stamp, and still opens without internet. */
export function CardPage() {
  const { card = '' } = useParams(), [c, set] = useState<LoyaltyCard | null>(() => read<LoyaltyCard | null>('c:' + card, null)), [bad, setBad] = useState(''), [old, setOld] = useState(false), had = useRef<number | null>(null)
  const load = useCallback(() => api<LoyaltyCard>('/card/' + card).then(x => {
    if (had.current !== null && x.have !== had.current) { chime(x.have > had.current ? 'ready' : 'order'); navigator.vibrate?.(120) }
    had.current = x.have; set(x); setOld(false); write('c:' + card, x); keepCard(x.restaurant.slug, card)
  }, (e: ApiError) => { if (e.status) setBad(e.message); else setOld(true) }), [card])
  useEffect(() => {
    void load()
    const es = new EventSource(`/api/card/${card}/live`); es.onmessage = () => void load()
    const t = setInterval(load, 30000), wake = () => { if (!document.hidden) void load() }; document.addEventListener('visibilitychange', wake)
    // On the home screen the card opens under the restaurant's name, not ours.
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]'), was = link?.href; if (link) link.href = `/api/card/${card}/app`
    return () => { es.close(); clearInterval(t); document.removeEventListener('visibilitychange', wake); if (link && was) link.href = was }
  }, [card, load])
  if (bad) return <Problem title={say('We could not open this page')} text={bad} />
  if (!c) return old ? <Problem title={say('Waiting for a connection')} text={say('No connection. Check the WiFi and try again.')} /> : <div style={{ height: '100dvh' }}><Spinner /></div>
  return <LangProvider langs={c.restaurant.langs}><Mine c={c} card={card} old={old} reload={load} /></LangProvider>
}
function Mine({ c, card, old, reload }: { c: LoyaltyCard; card: string; old: boolean; reload: () => Promise<void> }) {
  const r = c.restaurant, { t, lang } = useLang(), [svg, setSvg] = useState(''), [install, setInstall] = useState<Install | null>(null)
  usePageTitle(`${t('Loyalty card')}, ${r.name}`)
  useEffect(() => { void QRCode.toString(`${location.origin}/c/${card}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1d0f1a', light: '#ffffff' } }).then(setSvg) }, [card])
  useEffect(() => { const f = (e: Event) => { e.preventDefault(); setInstall(e as Install) }; addEventListener('beforeinstallprompt', f); return () => removeEventListener('beforeinstallprompt', f) }, [])
  const iphone = /iPhone|iPad/.test(navigator.userAgent), home = matchMedia('(display-mode: standalone)').matches
  const until = c.welcome && new Intl.DateTimeFormat(`${lang === 'en' ? 'en-GB' : lang}-u-nu-latn-ca-gregory`, { day: 'numeric', month: 'long' }).format(c.welcome.until)
  return <main className="l-page" style={brandVars(r.color)}>
    <div className="l-lang"><LangPick /></div>
    <CardFace r={r} mode={c.mode} have={c.have} need={c.need} dish={c.dish} who={c.name || c.phone} />
    {old && <p className="l-old" role="status"><Icon n="wifi" size={18} />{t('No internet. This is how your card looked last time.')}</p>}
    {svg && <figure className="l-code"><img src={'data:image/svg+xml;utf8,' + encodeURIComponent(svg)} alt="" /><figcaption>{t(c.have >= c.need && c.dish ? 'Show this code at the counter to get it' : 'Show this code at the counter')}</figcaption></figure>}
    {c.welcome && <section className="l-offer"><Icon n="gift" size={28} /><div><h2>{t('Welcome back')}</h2><p>{t('You get {n}% off until {date}. Enter your phone number at your table.', { n: c.welcome.pct, date: until! })}</p></div></section>}
    {c.birthday?.on && <section className="l-offer"><Icon n="gift" size={28} /><div><h2>{t('Happy birthday!')}</h2><p>{t('You get {n}% off today. Show this to your waiter before you pay.', { n: c.birthday.pct })}</p></div></section>}
    {!home && (install ? <Button icon="phone" onClick={() => void install.prompt().then(() => setInstall(null))}>{t('Put this card on my home screen')}</Button> : iphone && <p className="dim l-tip">{t('To keep this card on your home screen, tap Share, then Add to Home Screen.')}</p>)}
    <More c={c} card={card} reload={reload} />
  </main>
}
function More({ c, card, reload }: { c: LoyaltyCard; card: string; reload: () => Promise<void> }) {
  const { t, lang } = useLang(), { act, busy } = useAct(), b = c.birthday && !c.birthday.known, mail = c.restaurant.emails, [v, set] = useState({ email: '', news: c.news, day: '', month: '' })
  if (!b && !mail) return null
  const months = new Intl.DateTimeFormat(`${lang === 'en' ? 'en-GB' : lang}-u-nu-latn-ca-gregory`, { month: 'long', timeZone: 'UTC' }), last = v.month ? new Date(Date.UTC(2024, +v.month, 0)).getUTCDate() : 31, two = (n: string) => n.padStart(2, '0')
  const save = (e: FormEvent) => { e.preventDefault(); void act(async () => { await api('/card/' + card, { email: v.email, news: v.news, birthday: v.day && v.month ? `${two(v.month)}-${two(String(Math.min(+v.day, last)))}` : null }); await reload() }, t('Saved')) }
  return <details className="l-more"><summary>{t(b ? (mail ? 'Birthday and offers' : 'Get {n}% off on your birthday') : 'Offers by email', { n: c.birthday?.pct ?? 0 })}<Icon n="down" size={20} /></summary><form className="stack" onSubmit={save}>
    {b && <><p className="dim">{mail && <>{t('Get {n}% off on your birthday', { n: c.birthday!.pct })}. </>}{t('Tell us the day once. We do not ask for the year.')}</p><div className="row"><Field label={t('Day')}><select value={v.day} onChange={e => set({ ...v, day: e.target.value })}><option value="" />{Array.from({ length: last }, (_, i) => <option key={i}>{i + 1}</option>)}</select></Field><Field label={t('Month')}><select value={v.month} onChange={e => set({ ...v, month: e.target.value })}><option value="" />{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{months.format(Date.UTC(2024, i, 1))}</option>)}</select></Field></div></>}
    {mail && <><Field label={c.email ? t('New email (optional)') : t('Email (optional)')}><input type="email" dir="ltr" maxLength={120} autoComplete="email" value={v.email} onChange={e => set({ ...v, email: e.target.value })} /></Field><Switch on={v.news} onChange={news => set({ ...v, news })} label={t('Email me offers from {name}', { name: c.restaurant.name })} /><p className="dim">{t('You can stop it at any time with the link in each email.')}</p></>}
    <Button type="submit" kind="main" disabled={busy}>{t('Save')}</Button>
  </form></details>
}
