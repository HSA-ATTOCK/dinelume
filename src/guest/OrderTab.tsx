import { AnimatePresence, motion } from 'motion/react'
import type { GuestState, Menu, Order } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { mmss } from '../../shared/time.ts'
import { api, useNow } from '../lib/api.ts'
import { DishArt, DishPic } from '../lib/DishArt.tsx'
import { useLang } from '../lib/lang.tsx'
import type { Word } from '../lib/words.ts'
import { Icon } from '../lib/icons.tsx'
import { Avatar, Button, Empty, Sheet, Stepper, useAct } from '../lib/ui.tsx'

export function CartSheet({ open, onClose, s, menu, onSent }: { open: boolean; onClose: () => void; s: GuestState; menu: Menu; onSent: () => void }) {
  const { act, busy } = useAct(), { t, any, name } = useLang(), cur = s.restaurant.currency, total = s.cart.reduce((n, c) => n + c.qty * c.price, 0)
  const gone = s.cart.filter(c => menu.dishes.find(d => d.id === c.dishId)?.soldOut)
  return <Sheet open={open} onClose={onClose} title={t('Your table\'s order')}>
    {!s.cart.length ? <Empty icon="bag" title={t('Nothing here yet')} text={t('Anything you or your friends add shows up here.')} /> : <div className="stack">
      {s.visit.diners.filter(d => s.cart.some(c => c.dinerId === d.id)).map(d => <section key={d.id} className="cart-person">
        <h3 className="row"><Avatar name={d.name} color={d.color} size={30} />{d.id === s.me.id ? t('You') : d.name}</h3>
        <ul><AnimatePresence initial={false}>{s.cart.filter(c => c.dinerId === d.id).map(c => { const dish = menu.dishes.find(x => x.id === c.dishId); return (
          <motion.li key={c.id} layout exit={{ opacity: 0, x: -40 }}><span className="cart-art">{dish && <DishPic dish={dish} />}</span><span className="grow"><b>{dish ? name(dish) : c.name}</b><small className="dim">{[c.size && any(c.size), c.note].filter(Boolean).join(', ')}</small>{dish?.soldOut ? <small className="sold">{t('Sold out, please remove')}</small> : <span className="num">{money(c.price * c.qty, cur)}</span>}</span>
            <Stepper label={`${t('How many')} ${c.name}`} min={0} value={c.qty} onChange={n => void act(() => api('/guest/cart/' + c.id, { qty: n }))} /></motion.li>) })}</AnimatePresence></ul>
      </section>)}
      <div className="sheet-foot"><div><small className="dim">{t('Before tax')}</small><br /><b className="num big">{money(total, cur)}</b></div><Button kind="main" icon="fire" className="grow" disabled={busy || gone.length > 0} onClick={async () => { if (await act(() => api('/guest/order', {}), t('Order sent'))) onSent() }}>{t('Send the order')}</Button></div>
    </div>}
  </Sheet>
}

export function OrderTab({ s, menu, onMenu, onPlay }: { s: GuestState; menu: Menu; onMenu: () => void; onPlay: () => void }) {
  const { t } = useLang(), now = useNow(), orders = [...s.visit.orders].reverse()
  const waiting = orders.filter(o => o.status === 'placed'), busy = orders.filter(o => o.status === 'accepted' && o.items.some(i => i.status === 'cooking'))
  const ready = orders.some(o => o.status === 'accepted' && o.items.some(i => i.status === 'ready'))
  if (!orders.length) return <div className="order-empty"><Empty icon="fire" title={t('Nothing cooking yet')} text={t('Choose something from the menu and follow it here.')}><Button kind="main" onClick={onMenu}>{t('Open the menu')}</Button></Empty></div>
  // Show the order that will be finished last, so the timer covers the whole table.
  const lead = [...busy].sort((a, b) => b.dueAt! - a.dueAt!)[0], left = lead ? lead.dueAt! - now : 0, whole = lead ? lead.dueAt! - lead.acceptedAt! : 1, part = lead ? Math.max(0, Math.min(1, left / whole)) : waiting.length ? 1 : 0
  const title: Word = lead ? (left > 0 ? 'Your food is cooking' : 'Any minute now') : waiting.length ? 'Waiting for the staff to confirm' : ready ? 'On its way to you' : 'Enjoy your meal'
  return <div className="order-tab">
    <div className={`ring ${lead ? 'hot' : ''}`}>
      <svg viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="98" fill="none" stroke="var(--raised)" strokeWidth="14" /><circle cx="110" cy="110" r="98" fill="none" stroke={lead ? 'var(--cooking)' : 'var(--eating)'} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(lead ? part : 1) * 615.75} 616`} opacity={!lead && waiting.length ? 0 : 1} transform="rotate(-90 110 110)" style={{ transition: 'stroke-dasharray 1s linear' }} /></svg>
      <div className="ring-in">{lead && left > 0 ? <b className="num" role="timer">{mmss(left)}</b> : <span className="ring-art">{lead ? <Icon n="fire" size={62} /> : waiting.length ? <Icon n="clock" size={62} /> : <DishArt art={{ kind: 'curry', hue: 20 }} size={110} />}</span>}</div>
    </div>
    <h1>{t(title)}</h1>
    {(lead || waiting.length > 0) && <Button icon="game" onClick={onPlay}>{t('Play while you wait')}</Button>}
    <ul className="orders">{orders.map(o => <OrderCard key={o.id} o={o} s={s} menu={menu} />)}</ul>
  </div>
}
export const STATE: Record<string, Word> = { new: 'Sent', cooking: 'Cooking', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' }
const OrderCard = ({ o, s, menu }: { o: Order; s: GuestState; menu: Menu }) => { const { t, any, name } = useLang(), dishName = (id: string, n: string) => { const d = menu.dishes.find(x => x.id === id); return d ? name(d) : n }; return <li className="order-card">
  <h3 className="row between"><span>{t('Order {n}', { n: o.number })}</span><span className={`tone tone-${o.status === 'declined' ? 'help' : o.status === 'placed' ? 'ordering' : o.items.some(i => i.status === 'cooking' || i.status === 'ready') ? 'cooking' : 'eating'}`}>{t(o.status === 'declined' ? 'Not accepted' : o.status === 'placed' ? 'Sent' : o.items.some(i => i.status === 'cooking') ? 'Cooking' : o.items.some(i => i.status === 'ready') ? 'Ready' : 'Served')}</span></h3>
  {o.status === 'declined' && <p className="dim">{t('The staff could not take this order. Please call a waiter.')}</p>}
  <ul>{o.items.map(i => { const d = s.visit.diners.find(x => x.id === i.dinerId); return <li key={i.id} className={`st-${i.status}`}><span className="num">{i.qty}</span><span className="grow">{dishName(i.dishId, i.name)}{i.size && `, ${any(i.size)}`}</span>{d && <Avatar name={d.name} color={d.color} size={24} />}<small>{t(STATE[i.status])}</small></li> })}</ul>
</li> }
