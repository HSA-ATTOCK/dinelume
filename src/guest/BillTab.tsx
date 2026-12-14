import { useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { METHOD_LABEL, type GuestState, type Menu, type Method } from '../../shared/types.ts'
import { money, shareOf, splitEven } from '../../shared/money.ts'
import { api } from '../lib/api.ts'
import { useLang } from '../lib/lang.tsx'
import { Birthday, Rewards } from './PlayTab.tsx'
import { Icon, StarShape, type IconName } from '../lib/icons.tsx'
import { Avatar, Button, Empty, Field, useAct } from '../lib/ui.tsx'

type Mode = 'equal' | 'mine' | 'full'
const ICONS: Record<Method, IconName> = { cash: 'cash', card: 'card', bank: 'bank', wallet: 'wallet', gift: 'gift' }
const lines = (s: GuestState) => {
  const m = new Map<string, { id: string; plain: string; size: string | null; name: string; qty: number; sum: number }>()
  for (const i of s.visit.orders.filter(o => o.status === 'accepted').flatMap(o => o.items)) {
    if (i.status === 'cancelled') continue
    const name = i.size ? `${i.name}, ${i.size}` : i.name, k = name + i.price, e = m.get(k) ?? { id: i.dishId, plain: i.name, size: i.size, name, qty: 0, sum: 0 }
    e.qty += i.qty; e.sum += i.qty * i.price; m.set(k, e)
  }
  return [...m.values()]
}
function Lines({ s, menu }: { s: GuestState; menu: Menu }) {
  const { t, any, name } = useLang(), b = s.visit.bill, $ = (n: number) => money(n, s.restaurant.currency)
  return <dl className="lines">
    {lines(s).map(l => <div key={l.name + l.sum}><dt>{(d => d ? name(d) : l.plain)(menu.dishes.find(d => d.id === l.id))}{l.size && `, ${any(l.size)}`}{l.qty > 1 && ` × ${l.qty}`}</dt><dd>{l.sum ? $(l.sum) : t('Free')}</dd></div>)}
    <div className="rule"><dt>{t('Subtotal')}</dt><dd>{$(b.subtotal)}</dd></div>
    {b.discount > 0 && <div><dt>{t('Discount')}</dt><dd>−{$(b.discount)}</dd></div>}{b.service > 0 && <div><dt>{t('Service')}</dt><dd>{$(b.service)}</dd></div>}{b.tax > 0 && <div><dt>{t('Tax')}</dt><dd>{$(b.tax)}</dd></div>}
    <div className="total"><dt>{t('Total')}</dt><dd>{$(b.total)}</dd></div>
    {b.paid > 0 && <div><dt>{t('Paid')}</dt><dd>{$(b.paid)}</dd></div>}{b.tips > 0 && <div><dt>{t('Tips')}</dt><dd>{$(b.tips)}</dd></div>}
  </dl>
}

export function BillTab({ s, menu, onMenu }: { s: GuestState; menu: Menu; onMenu: () => void }) {
  const { act, busy } = useAct(), { t, any } = useLang(), [mode, setMode] = useState<Mode>(s.visit.diners.length > 1 ? 'equal' : 'full'), [tip, setTip] = useState(0), [method, setMethod] = useState<Method>('cash'), [code, setCode] = useState('')
  const b = s.visit.bill, $ = (n: number) => money(n, s.restaurant.currency), me = s.visit.diners.findIndex(d => d.id === s.me.id), many = s.visit.diners.length
  if (!b.total) return <Empty icon="bill" title={t('No bill yet')} text={t(s.visit.orders.some(o => o.status === 'placed') ? 'It appears as soon as the staff accept your order.' : 'Order something and it will be added up here.')}><Button kind="main" onClick={onMenu}>{t('Open the menu')}</Button></Empty>
  const own = s.visit.orders.filter(o => o.status === 'accepted').flatMap(o => o.items).filter(i => i.dinerId === s.me.id && i.status !== 'cancelled').reduce((n, i) => n + i.price * i.qty, 0)
  const amount = Math.min(b.remaining, mode === 'full' ? b.remaining : mode === 'mine' ? shareOf(own, b.subtotal, b.total) : splitEven(b.total, many)[me]), tipSum = Math.round((amount * tip) / 100)
  const mine = s.visit.payments.find(p => p.dinerId === s.me.id && p.status === 'pending'), paid = s.visit.payments.filter(p => p.status === 'confirmed')
  return <div className="bill">
    <h1>{t('Your bill')}</h1><div className="paper"><Lines s={s} menu={menu} /></div>
    {paid.length > 0 && <ul className="paid-by">{paid.map(p => { const d = s.visit.diners.find(x => x.id === p.dinerId); return <li key={p.id} className="row">{d ? <Avatar name={d.name} color={d.color} size={30} /> : <Icon n="check" />}<span className="grow">{d ? (d.id === s.me.id ? t('You') : d.name) : t('Paid to staff')}, {any(METHOD_LABEL[p.method])}</span><b className="num">{$(p.amount + p.tip)}</b></li> })}</ul>}
    {mine ? <section className="paying"><h2>{t(mine.method === 'gift' ? 'Your gift card pays {x}' : 'Have {x} ready', { x: $(mine.amount + mine.tip) })}</h2><p>{mine.method === 'gift' ? t('A waiter will confirm it.') : <>{t('A waiter is coming to take your payment.')} {any(METHOD_LABEL[mine.method])}</>}</p><Button kind="ghost" disabled={busy} onClick={() => act(() => api('/guest/pay/cancel', {}))}>{t('Change how I pay')}</Button></section>
      : b.remaining > 0 ? <section className="stack pay-form">
        {many > 1 && <div className="splits" role="group" aria-label="How to split">{([['equal', t('Split by {n}', { n: many }), splitEven(b.total, many)[me]], ['mine', t('Only mine'), shareOf(own, b.subtotal, b.total)], ['full', b.paid + b.pending ? t('The rest') : t('Everything'), b.remaining]] as const).map(([k, n, v]) => <button type="button" key={k} aria-pressed={mode === k} onClick={() => setMode(k)}><span>{n}</span><b className="num">{$(Math.min(v, b.remaining))}</b></button>)}</div>}
        <div className="field"><span>{t('Add a tip')}</span><div className="chips">{[0, 5, 10, 15].map(n => <button type="button" key={n} aria-pressed={tip === n} onClick={() => setTip(n)}>{n ? `${n}%` : t('No tip')}</button>)}</div></div>
        <div className="field"><span>{t('Pay with')}</span><div className="methods">{(Object.keys(METHOD_LABEL) as Method[]).map(m => <button type="button" key={m} aria-pressed={method === m} onClick={() => setMethod(m)}><Icon n={ICONS[m]} size={25} />{any(METHOD_LABEL[m])}</button>)}</div></div>
        {method === 'gift' && <Field label={t('Gift card code')} hint={t('If the card has less than this, you pay the rest another way.')}><input dir="ltr" className="code" value={code} maxLength={14} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCDE-12345" onChange={e => setCode(e.target.value.toUpperCase())} /></Field>}
        <Button kind="main" wide disabled={busy || amount <= 0 || (method === 'gift' && code.replace(/[^A-Z0-9]/g, '').length !== 10)} onClick={() => act(() => api('/guest/pay', { mode, tipPct: tip, method, ...(method === 'gift' && { code }) }), t('A waiter is on the way'))}>{amount > 0 ? <>{t('Ask to pay')} <span className="num">{$(amount + tipSum)}</span></> : t('You have no dishes on this bill')}</Button>
      </section> : <section className="paying done"><h2>{t(b.pending ? 'Everyone has asked to pay' : 'All paid. Thank you!')}</h2></section>}
    <EmailReceipt s={s} />
    <Birthday s={s} />
    <Rewards s={s} menu={menu} />
    {paid.length > 0 && <Review s={s} />}
  </div>
}

function EmailReceipt({ s }: { s: GuestState }) {
  const [open, setOpen] = useState(false), [email, set] = useState(''), { act, busy } = useAct(), { t } = useLang()
  if (!s.restaurant.emails || !s.visit.bill.total) return null
  if (!open) return <Button icon="bill" onClick={() => setOpen(true)}>{t('Email me the receipt')}</Button>
  return <form className="stack" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/guest/receipt', { email }), t('Receipt sent'))) setOpen(false) }}><Field label={t('Email address')}><input type="email" dir="ltr" required autoFocus maxLength={120} autoComplete="email" value={email} onChange={e => set(e.target.value)} /></Field><Button type="submit" kind="main" disabled={busy}>{t('Send the receipt')}</Button></form>
}
function Review({ s }: { s: GuestState }) {
  const [stars, set] = useState(0), [text, setText] = useState(''), { act, busy } = useAct(), { t } = useLang()
  if (s.reviewed) return <section className="review"><h2>{t('Thanks for the review')}</h2><p className="dim">{t('The owner can see it already.')}</p><OnGoogle url={s.restaurant.google} /></section>
  return <section className="review"><h2>{t('How was your meal?')}</h2>
    <div className="stars" role="group" aria-label="Rating">{[1, 2, 3, 4, 5].map(i => <motion.button type="button" key={i} whileTap={{ scale: 1.4 }} aria-pressed={stars >= i} aria-label={`${i} ${i > 1 ? 'stars' : 'star'}`} className={i <= stars ? 'on' : ''} onClick={() => set(i)}><StarShape size={42} on={i <= stars} /></motion.button>)}</div>
    {stars > 0 && <motion.div className="stack" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}><Field label={t(stars > 3 ? 'What did you enjoy? (optional)' : 'What should we fix? (optional)')}><textarea maxLength={500} value={text} onChange={e => setText(e.target.value)} /></Field><Button kind="main" disabled={busy} onClick={() => act(() => api('/guest/review', { stars, text }), t('Review posted'))}>{t('Post review')}</Button></motion.div>}
    <OnGoogle url={s.restaurant.google} />
  </section>
}
/** Everyone gets this, whatever they thought of the meal. Google does not allow asking only the happy ones. */
export function OnGoogle({ url }: { url: string }) {
  const { t } = useLang()
  return url ? <div className="on-google"><p>{t('Would you also tell others on Google?')}</p><a className="btn btn-soft" href={url} target="_blank" rel="noreferrer"><Icon n="star" />{t('Review us on Google')}</a></div> : null
}
export function Finished({ s, menu, onAgain }: { s: GuestState; menu: Menu; onAgain: () => void }) {
  const { t } = useLang()
  return <main className="finished">
    <motion.article className="receipt" initial={{ y: -120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', damping: 20 }}>
      <h1>{s.restaurant.name}</h1><p>{s.restaurant.address}</p><p>{t('Table {n}', { n: s.tableLabel })}, {new Date(s.visit.openedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p><Lines s={s} menu={menu} />
      {s.visit.bill.total > 0 && s.visit.bill.paid >= s.visit.bill.total && <motion.span className="stamp" initial={{ scale: 2.4, opacity: 0, rotate: 8 }} animate={{ scale: 1, opacity: 1, rotate: -7 }} transition={{ delay: 0.6, type: 'spring', damping: 14 }}>{t('Paid')}</motion.span>}
    </motion.article>
    <div className="row no-print wrap"><Button icon="download" onClick={() => print()}>{t('Save or print receipt')}</Button><Button onClick={onAgain}>{t('Back to the table')}</Button></div>
    <div className="no-print"><EmailReceipt s={s} /></div>
    {s.visit.orders.some(o => o.status === 'accepted') && <div className="no-print"><Review s={s} /></div>}
  </main>
}
