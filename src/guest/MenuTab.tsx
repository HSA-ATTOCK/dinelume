import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { Dish, HappyNow, Menu } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { sceneFor } from '../../shared/scenes.ts'
import { offer } from '../../shared/hours.ts'
import { api } from '../lib/api.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { Icon } from '../lib/icons.tsx'
import { useLang } from '../lib/lang.tsx'
import type { Word } from '../lib/words.ts'
import { Button, Empty, Field, Sheet, Spinner, Stepper, useAct } from '../lib/ui.tsx'
import { read, write } from './usual.ts'
import { Waiter, type Said } from './Waiter.tsx'

const TableDish = lazy(() => import('../food/TableDish.tsx'))

export const Spice = ({ n }: { n: number }) => n ? <span className="spice" aria-label={`Spice level ${n} of 3`}>{[1, 2, 3].map(i => <i key={i} className={i <= n ? 'on' : ''}><Icon n="chili" size={17} /></i>)}</span> : null
export const Diet = ({ veg }: { veg: boolean }) => { const { t } = useLang(); return <span className={`diet ${veg ? 'veg' : ''}`}>{t(veg ? 'Veg' : 'Non-veg')}</span> }
const from = (d: Dish) => d.sizes.length ? Math.min(...d.sizes.map(s => s.price)) : d.price
/** The price now, with the usual price struck through while an offer runs. */
export const Price = ({ d, h, cur, price = from(d) }: { d: Dish; h: HappyNow | null; cur: string; price?: number }) => { const p = offer(h, d.categoryId, price); return <span className="num">{money(p, cur)}{p < price && <> <s className="dim">{money(price, cur)}</s></>}</span> }

export interface Adding { dish: Dish; size: string | null; qty: number; note: string; deal?: boolean }
/** The menu, for a table's shared order and for takeaway alike. Whoever shows it decides what adding a dish does. */
export function MenuTab({ menu, cur, happy, count, onAdd, away, usual = [], slug, ask }: { slug: string; /** Where the AI waiter answers, if it does here. */ ask?: string | false; /** What this phone ordered here last time. */ usual?: Adding[]; menu: Menu; cur: string; happy: HappyNow | null; count: (dishId: string) => number; onAdd: (a: Adding[]) => Promise<unknown>; away?: boolean }) {
  const [q, setQ] = useState(''), [eats, setEats] = useState(() => read('eats', { veg: false, avoid: [] as string[] })), [open, setOpen] = useState<string | null>(null), [filters, setFilters] = useState(false)
  const { act, busy } = useAct(), { t, any, name, about, lang } = useLang(), [help, setHelp] = useState(false), [said, setSaid] = useState<Said[]>([]), [pairs, setPairs] = useState<Record<string, string[]>>({})
  useEffect(() => { api<Record<string, string[]>>('/with/' + slug).then(setPairs, () => {}) }, [slug])
  const allergens = useMemo(() => [...new Set(menu.dishes.flatMap(d => d.allergens))].sort(), [menu])
  // Allergies chosen at another restaurant only count when this menu uses them too.
  const veg = eats.veg, avoid = allergens.filter(a => eats.avoid.includes(a)), keep = (e: typeof eats) => { setEats(e); write('eats', e) }
  const safe = (d: Dish) => (!veg || d.veg) && !d.allergens.some(a => avoid.includes(a)), hidden = menu.dishes.filter(d => !safe(d)).length, again = usual.filter(u => safe(u.dish))
  const words = (d: Dish) => `${d.name} ${d.description} ${name(d)} ${about(d)}`.toLowerCase()
  const shown = menu.dishes.filter(d => safe(d) && words(d).includes(q.trim().toLowerCase()))
  const plain = !q.trim(), popular = shown.filter(d => d.popular && !d.soldOut), live = menu.dishes.find(d => d.id === open)
  const quick = (d: Dish) => d.sizes.length || d.dealDishId ? setOpen(d.id) : void act(() => onAdd([{ dish: d, size: null, qty: 1, note: '' }]))
  const cheap = happy?.categories.length ? menu.categories.filter(c => happy.categories.includes(c.id)).map(c => lang === 'en' ? c.name.toLowerCase() : name(c)).join(', ') : t('the whole menu')

  return <>
    <div className="menu-top">
      <div className="search"><Icon n="search" /><input type="search" aria-label={t('Search dishes')} placeholder={t('Search dishes')} value={q} onChange={e => setQ(e.target.value)} /></div>
      <Button small kind={veg || avoid.length ? 'main' : 'soft'} aria-expanded={filters} onClick={() => setFilters(!filters)}>{t('Allergies')}{avoid.length + +veg ? ` (${avoid.length + +veg})` : ''}</Button>
    </div>
    {filters && <motion.div className="filters" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><p>{t('Choose what you cannot eat. We hide those dishes and remember it on this phone.')}</p><div className="chips"><button type="button" aria-pressed={veg} onClick={() => keep({ ...eats, veg: !veg })}>{t('Vegetarian only')}</button>{allergens.map(a => <button type="button" key={a} aria-pressed={avoid.includes(a)} onClick={() => keep({ ...eats, avoid: eats.avoid.includes(a) ? eats.avoid.filter(x => x !== a) : [...eats.avoid, a] })}>{t('No {x}', { x: lang === 'en' ? a.toLowerCase() : any(a) })}</button>)}</div><p className="dim">{t(away ? 'For a serious allergy, please call the restaurant.' : 'For a serious allergy, please tell a waiter as well.')}</p></motion.div>}
    {!filters && hidden > 0 && <p className="hidden-note"><span>{t('{n} dishes are hidden', { n: hidden })}: {[veg && t('Vegetarian only'), ...avoid.map(a => t('No {x}', { x: lang === 'en' ? a.toLowerCase() : any(a) }))].filter(Boolean).join(', ')}</span> <button type="button" className="link" onClick={() => setFilters(true)}>{t('Change')}</button></p>}
    {ask && plain && menu.dishes.length > 3 && <button type="button" className="aw-open" onClick={() => setHelp(true)}><Icon n="spark" size={26} /><span><b>{t('Help me choose')}</b><small>{t('Ask in your own words')}</small></span><Icon n="right" size={20} /></button>}
    {plain && again.length > 0 && <motion.section className="usual" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}><span className="usual-art">{again.slice(0, 3).map(u => <span key={u.dish.id + u.size + u.note}><DishPic dish={u.dish} /></span>)}</span><div className="grow"><h2>{t('Your usual')}</h2><p>{again.map(u => `${u.qty} × ${name(u.dish)}${u.size ? `, ${any(u.size)}` : ''}`).join('; ')}</p></div><Button kind="main" disabled={busy} onClick={() => void act(() => onAdd(again), t('Added to your order'))}>{t('Order it again')}</Button></motion.section>}
    {happy && <motion.div className="happy" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}><Icon n="gift" size={26} /><div><b>{happy.name}</b><p>{t('{n}% off {what}', { n: happy.pct, what: cheap })} {happy.to === '23:59' ? t('today') : t('until {time}', { time: happy.to })}</p></div></motion.div>}
    {plain && menu.dishes.length > 0 && <nav className="cats" aria-label={t('Menu')}>{menu.categories.filter(c => shown.some(d => d.categoryId === c.id)).map(c => <a key={c.id} href={'#c' + c.id} onClick={e => { e.preventDefault(); document.getElementById('c' + c.id)?.scrollIntoView() }}>{name(c)}</a>)}</nav>}

    {plain && popular.length > 2 && <section className="popular"><h2>{t('Most ordered')}</h2><ul>{popular.map((d, i) => <li key={d.id}><motion.button type="button" onClick={() => setOpen(d.id)} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}><span className="pop-art"><DishPic dish={d} /></span><b>{name(d)}</b><Price d={d} h={happy} cur={cur} /></motion.button></li>)}</ul></section>}

    {menu.categories.map(c => {
      const list = shown.filter(d => d.categoryId === c.id); if (!list.length) return null
      return <section key={c.id} id={'c' + c.id} className="menu-sec"><h2>{name(c)}</h2><ul className="dishes">{list.map(d => { const n = count(d.id), [pre, post] = t('from {price}').split('{price}'); return (
        <li key={d.id} className={d.soldOut ? 'gone' : ''}>
          <button type="button" className="dish" onClick={() => setOpen(d.id)}><span className="dish-art"><DishPic dish={d} /></span><span className="dish-text"><b>{name(d)}</b><small>{about(d)}</small><span className="row wrap"><strong>{d.sizes.length > 1 && pre}<Price d={d} h={happy} cur={cur} />{d.sizes.length > 1 && post}</strong><Spice n={d.spice} /></span></span></button>
          {d.soldOut ? <span className="sold">{t('Sold out')}</span> : <button type="button" className={`add ${n ? 'has' : ''}`} disabled={busy} aria-label={t('Add {dish}', { dish: name(d) })} onClick={() => quick(d)}>{n ? <motion.b key={n} initial={{ scale: 1.7 }} animate={{ scale: 1 }}>{n}</motion.b> : <Icon n="plus" />}</button>}
        </li>) })}</ul></section>
    })}
    {!shown.length && (menu.dishes.length ? <Empty icon="search" title={t('No dishes match')} text={t('Try another word or remove a filter.')}><Button onClick={() => { setQ(''); keep({ veg: false, avoid: [] }) }}>{t('Show the whole menu')}</Button></Empty> : <Empty icon="book" title={t('The menu is being written')} text={t('Please ask what is cooking today.')} />)}
    <Sheet open={!!live} onClose={() => setOpen(null)} title={live ? name(live) : ''}>{live && <DishCard key={live.id} d={live} menu={menu} cur={cur} h={happy} safe={safe} onAdd={onAdd} onDone={() => setOpen(null)} onOpen={setOpen} also={(pairs[live.id] ?? []).flatMap(id => menu.dishes.filter(x => x.id === id && !x.soldOut && safe(x) && x.id !== live.dealDishId))} />}</Sheet>
    {ask && <Sheet open={help} onClose={() => setHelp(false)} title={t('Help me choose')}><Waiter path={ask} menu={menu} cur={cur} happy={happy} eats={{ veg, avoid }} said={said} setSaid={setSaid} onAdd={onAdd} away={away} /></Sheet>}
  </>
}

const HEAT: Word[] = ['Not spicy', 'Mild', 'Medium', 'Hot']
function DishCard({ d, menu, cur, h, safe, onAdd, onDone, also, onOpen }: { /** What other tables ordered with it. */ also: Dish[]; onOpen: (id: string) => void; safe: (d: Dish) => boolean; h: HappyNow | null; d: Dish; menu: Menu; cur: string; onAdd: (a: Adding[]) => Promise<unknown>; onDone: () => void }) {
  const [size, setSize] = useState(d.sizes[0]?.name ?? null), [qty, setQty] = useState(1), [note, setNote] = useState(''), [deal, setDeal] = useState(false), [solid, setSolid] = useState(false), model = sceneFor(d), { act, busy } = useAct(), { t, any, name, about } = useLang()
  const extra = menu.dishes.find(x => x.id === d.dealDishId && !x.soldOut && safe(x)), price = offer(h, d.categoryId, d.sizes.find(x => x.name === size)?.price ?? d.price), extraUsual = extra ? from(extra) : 0, extraNow = extra ? Math.min(d.dealPrice ?? extraUsual, offer(h, extra.categoryId, extraUsual)) : 0
  const add = () => act(async () => { await onAdd([{ dish: d, size, qty, note }, ...(deal && extra ? [{ dish: extra, size: extra.sizes[0]?.name ?? null, qty: 1, note: '', deal: true }] : [])]); onDone() }, t('{dish} added', { dish: name(d) }))
  return <div className="stack dish-card">
    {solid && model ? <Suspense fallback={<div className="t3d-view"><Spinner /></div>}><TableDish id={model.id} name={name(d)} /></Suspense> : <motion.div className="dish-hero" initial={{ rotate: -50, scale: 0.7 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', damping: 16, stiffness: 120 }}><DishPic dish={d} /></motion.div>}
    {model && !solid && <Button small icon="cube" className="t3d-open" onClick={() => setSolid(true)}>{t('See it on your table')}</Button>}
    {d.description && <p>{about(d)}</p>}
    <dl className="facts">
      <div><dt>{t('Diet')}</dt><dd><Diet veg={d.veg} /></dd></div>
      <div><dt>{t('Allergens')}</dt><dd>{d.allergens.map(any).join(', ') || t('None listed')}</dd></div>
      <div><dt>{t('Spice')}</dt><dd>{d.spice ? <span className="row"><Spice n={d.spice} />{t(HEAT[d.spice])}</span> : t('Not spicy')}</dd></div>
      <div><dt>{t('Ready in')}</dt><dd>{t('about {n} min', { n: d.prepMin })}</dd></div>
    </dl>
    {d.sizes.length > 0 && <fieldset className="sizes"><legend>{t('Size')}</legend>{d.sizes.map(x => <label key={x.name}><input type="radio" name="size" checked={size === x.name} onChange={() => setSize(x.name)} /><b>{any(x.name)}</b><Price d={d} h={h} cur={cur} price={x.price} /></label>)}</fieldset>}
    {extra && d.dealPrice != null && <label className="deal"><input type="checkbox" checked={deal} onChange={e => setDeal(e.target.checked)} /><span className="deal-art"><DishPic dish={extra} /></span><span className="grow"><b>{t('Add {dish}', { dish: name(extra) })}</b><span className="num">{money(extraNow, cur)} <s className="dim">{money(extraUsual, cur)}</s></span></span><i><Icon n={deal ? 'check' : 'plus'} /></i></label>}
    {also.length > 0 && <section className="also"><h3>{t('Guests often add')}</h3><ul>{also.map(x => <li key={x.id}><button type="button" className="also-dish" onClick={() => onOpen(x.id)}><span><DishPic dish={x} /></span><b>{name(x)}</b><Price d={x} h={h} cur={cur} /></button><button type="button" className="add" disabled={busy} aria-label={t('Add {dish}', { dish: name(x) })} onClick={() => x.sizes.length ? onOpen(x.id) : void act(() => onAdd([{ dish: x, size: null, qty: 1, note: '' }]), t('{dish} added', { dish: name(x) }))}><Icon n="plus" /></button></li>)}</ul></section>}
    <Field label={t('Note for the kitchen')}><input value={note} maxLength={140} onChange={e => setNote(e.target.value)} placeholder={t('Less salt, no onion')} /></Field>
    <div className="sheet-foot"><Stepper label={t('How many')} value={qty} onChange={setQty} /><Button kind="main" className="grow" disabled={busy || d.soldOut} onClick={add}>{d.soldOut ? t('Sold out') : <>{t('Add')} <span className="num">{money(price * qty + (deal ? extraNow : 0), cur)}</span></>}</Button></div>
  </div>
}
