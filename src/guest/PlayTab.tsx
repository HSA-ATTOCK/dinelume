import { useEffect, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { GuestState, Menu } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { useLang } from '../lib/lang.tsx'
import { Icon } from '../lib/icons.tsx'
import { keepCard, ownCard } from '../site/Card.tsx'
import { Avatar, Button, Field, IconButton, useAct, useToast } from '../lib/ui.tsx'

interface Q { total: number; done: number; next: { q: string; options: string[] } | null }
export function PlayTab({ s, menu }: { s: GuestState; menu: Menu }) {
  return <div className="play"><Quiz s={s} /><Rewards s={s} menu={menu} /><Birthday s={s} />{s.wifi && <Wifi {...s.wifi} />}</div>
}
function Quiz({ s }: { s: GuestState }) {
  const [q, setQ] = useState<Q | null>(null), [pick, setPick] = useState<{ i: number; answer: number } | null>(null), { act, busy } = useAct()
  const load = () => api<Q>('/guest/quiz').then(x => { setQ(x); setPick(null) }, () => {})
  useEffect(() => { void load() }, [])
  const choose = (i: number) => act(async () => { const r = await api('/guest/quiz', { q: q!.done, choice: i }); setPick({ i, answer: r.answer }); setTimeout(load, 1500) })
  const top = Math.max(...s.visit.diners.map(d => d.score))
  return <section className="quiz" lang="en" dir="ltr">
    <h1>Spice quiz</h1>
    <ul className="scores">{[...s.visit.diners].sort((a, b) => b.score - a.score).map(d => <motion.li layout key={d.id} className={d.score === top && top > 0 ? 'lead' : ''}><Avatar name={d.name} color={d.color} size={48} /><span>{d.id === s.me.id ? 'You' : d.name}</span><motion.b key={d.score} className="num" initial={{ scale: 1.6 }} animate={{ scale: 1 }}>{d.score}</motion.b></motion.li>)}</ul>
    <AnimatePresence mode="wait">{q?.next ? <motion.div key={q.done} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.2 }}>
      <p className="dim">Question {q.done + 1} of {q.total}</p><h2>{q.next.q}</h2>
      <div className="answers">{q.next.options.map((o, i) => <button type="button" key={o} disabled={busy || !!pick} className={pick ? (i === pick.answer ? 'right' : i === pick.i ? 'wrong' : 'off') : ''} onClick={() => choose(i)}>{o}{pick && i === pick.answer && <Icon n="check" />}{pick && i === pick.i && i !== pick.answer && <Icon n="x" />}</button>)}</div>
    </motion.div> : q && <motion.div key="end" className="quiz-end" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Icon n="star" size={44} /><h2>You got {s.me.score} of {q.total}</h2><p className="dim">{s.visit.diners.length > 1 ? (s.me.score === top ? 'Nobody at your table has beaten that.' : 'Someone at your table did better.') : 'Ask a friend to join the table and beat it.'}</p></motion.div>}</AnimatePresence>
  </section>
}
/** A stamp card or a points bar, depending on what the owner chose. The short form only shows a reward that is ready. */
export function Rewards({ s, menu, brief }: { s: GuestState; menu: Menu; brief?: boolean }) {
  const r = s.rewards, [phone, setPhone] = useState(''), { act, busy } = useAct(), { t, name } = useLang()
  if (!r.dishName) return null
  const own = ownCard(s.restaurant.slug)
  const found = menu.dishes.find(d => d.name === r.dishName), dish = found ? name(found) : r.dishName, have = r.points ?? 0, left = r.threshold - have, stamps = r.mode === 'visits'
  const redeem = () => void act(() => api('/guest/redeem', {}), t('Sent to the staff to confirm'))
  if (brief) return <motion.button type="button" className="prize" disabled={busy} onClick={redeem} initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }}>{found && <span><DishPic dish={found} /></span>}<b>{t('Your free {dish} is ready', { dish })}</b><em>{t('Get it now')}</em></motion.button>
  return <section className="rewards">
    <h2>{r.points === null ? t('Earn a free {dish}', { dish }) : r.redeemable || left <= 0 ? t('Your free {dish} is ready', { dish }) : t(!stamps ? '{n} points to a free {dish}' : left === 1 ? 'One more visit to a free {dish}' : '{n} more visits to a free {dish}', { n: left, dish })}</h2>
    {stamps ? <ol className="stamps" aria-label={t('{n} of {all} stamps', { n: Math.min(have, r.threshold), all: r.threshold })}>{Array.from({ length: r.threshold }, (_, i) => <motion.li key={i} className={i < have ? 'on' : ''} initial={{ scale: i < have ? 1.7 : 0.9, opacity: 0, rotate: i < have ? 14 : 0 }} animate={{ scale: 1, opacity: 1, rotate: i < have ? (i % 2 ? 7 : -8) : 0 }} transition={{ delay: 0.1 + i * 0.07, type: 'spring', damping: 13, stiffness: 260 }}>{i < have ? <Icon n="check" size={22} /> : i + 1}</motion.li>)}<motion.li className="gift" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.1 + r.threshold * 0.07, type: 'spring', damping: 12 }}>{found ? <DishPic dish={found} /> : <Icon n="gift" size={26} />}</motion.li></ol>
      : r.points !== null && <div className="points"><strong className="num">{have}</strong><div className="track" role="progressbar" aria-valuenow={have} aria-valuemin={0} aria-valuemax={r.threshold} aria-label={t('Points')}><motion.i initial={{ width: 0 }} animate={{ width: `${Math.min(1, have / r.threshold) * 100}%` }} transition={{ duration: 0.9 }} /></div><span className="dim">{r.threshold}</span></div>}
    {r.points === null ? <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void act(async () => { const { card } = await api('/guest/member', { phone }); if (card) keepCard(s.restaurant.slug, card) }, t('You are collecting rewards')) }}>
      <p className="dim">{t(stamps ? 'You get one stamp for each paid visit. {n} stamps gets you one free.' : 'You earn points when the bill is paid. {n} points gets you one free.', { n: r.threshold })}</p>
      <Field label={t('Phone number')} hint={t('Used only for your rewards at this restaurant.')}><input type="tel" required minLength={7} value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></Field><Button type="submit" kind="main" icon="gift" disabled={busy}>{t('Start collecting')}</Button>
    </form> : r.redeemable ? <Button kind="main" icon="gift" wide disabled={busy} onClick={redeem}>{t('Get it now')}</Button> : <p className="dim">{t('Collecting on {phone}. This meal is added when you pay.', { phone: r.phone! })}</p>}
    {r.points !== null && own && <a className="btn btn-soft" href={'/c/' + own} target="_blank" rel="noreferrer"><Icon n="star" size={19} />{t('Open my loyalty card')}</a>}
  </section>
}
/** The birthday offer: told once, then ready in that week. Staff take the discount off the bill. */
export function Birthday({ s }: { s: GuestState }) {
  const b = s.birthday, { act, busy } = useAct(), { t, lang } = useLang(), [v, set] = useState({ phone: '', month: 1, day: 1, email: '' })
  if (!b) return null
  if (b.on) return <motion.section className="bday on" initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Icon n="gift" size={34} /><div><h2>{t('Happy birthday!')}</h2><p>{t('You get {n}% off today. Show this to your waiter before you pay.', { n: b.pct })}</p></div></motion.section>
  if (b.known) return <section className="bday"><Icon n="gift" size={28} /><p>{t('We have your birthday. Come that week for {n}% off.', { n: b.pct })}</p></section>
  const months = new Intl.DateTimeFormat(`${lang === 'en' ? 'en-GB' : lang}-u-nu-latn-ca-gregory`, { month: 'long', timeZone: 'UTC' }), last = new Date(Date.UTC(2024, v.month, 0)).getUTCDate(), two = (n: number) => String(n).padStart(2, '0')
  const save = (e: FormEvent) => { e.preventDefault(); void act(() => api('/guest/birthday', { phone: s.rewards.phone ?? v.phone, birthday: `${two(v.month)}-${two(Math.min(v.day, last))}`, email: v.email }), t('Birthday saved')) }
  return <details className="bday-ask"><summary><Icon n="gift" size={28} /><h2>{t('Get {n}% off on your birthday', { n: b.pct })}</h2></summary><form className="stack" onSubmit={save}>
    <p className="dim">{t('Tell us the day once. We do not ask for the year.')}</p>
    <div className="row"><Field label={t('Day')}><select value={Math.min(v.day, last)} onChange={e => set({ ...v, day: +e.target.value })}>{Array.from({ length: last }, (_, i) => <option key={i}>{i + 1}</option>)}</select></Field><Field label={t('Month')}><select value={v.month} onChange={e => set({ ...v, month: +e.target.value })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{months.format(Date.UTC(2024, i, 1))}</option>)}</select></Field></div>
    {!s.rewards.phone && <Field label={t('Phone number')} hint={t('Used only for your rewards at this restaurant.')}><input type="tel" dir="ltr" required minLength={7} value={v.phone} onChange={e => set({ ...v, phone: e.target.value })} autoComplete="tel" /></Field>}
    {s.restaurant.emails && <Field label={t('Email (optional)')} hint={t('We email you before your birthday. You can stop it at any time.')}><input type="email" dir="ltr" maxLength={120} value={v.email} onChange={e => set({ ...v, email: e.target.value })} autoComplete="email" /></Field>}
    <Button type="submit" kind="main" disabled={busy}>{t('Save my birthday')}</Button>
  </form></details>
}
function Wifi({ name, pass }: { name: string; pass: string }) {
  const toast = useToast(), { t } = useLang()
  return <section className="wifi row"><Icon n="wifi" size={30} /><div className="grow"><b>{name}</b><p className="dim">{pass || t('No password needed')}</p></div>{pass && <IconButton n="copy" label={t('Copy WiFi password')} onClick={() => navigator.clipboard?.writeText(pass).then(() => toast(t('Password copied')), () => toast('Copying is blocked. Type it in by hand.', true))} />}</section>
}
