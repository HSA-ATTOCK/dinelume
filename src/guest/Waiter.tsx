import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import type { HappyNow, Menu, WaiterPick, WaiterSays } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { Icon } from '../lib/icons.tsx'
import { useLang } from '../lib/lang.tsx'
import type { Word } from '../lib/words.ts'
import { canListen, listen, localeOf } from '../lib/voice.ts'
import { IconButton, useAct, useToast } from '../lib/ui.tsx'
import { Price, type Adding } from './MenuTab.tsx'

export interface Said { who: 'user' | 'model'; text: string; picks?: WaiterPick[] }
const IDEAS: Word[] = ['What do you recommend?', 'Something light and not spicy', 'A full meal for two']
/** Asks the AI waiter. It only ever suggests dishes from this menu, and adding one works like everywhere else. */
export function Waiter({ path, menu, cur, happy, eats, said, setSaid, onAdd, away }: { path: string; menu: Menu; cur: string; happy: HappyNow | null; eats: { veg: boolean; avoid: string[] }; said: Said[]; setSaid: (s: Said[]) => void; onAdd: (a: Adding[]) => Promise<unknown>; away?: boolean }) {
  const { t, any, name, lang } = useLang(), toast = useToast(), { act, busy } = useAct(), adding = useAct(), [text, setText] = useState(''), [ear, setEar] = useState(false), stop = useRef<(() => void) | null>(null), end = useRef<HTMLDivElement>(null)
  useEffect(() => () => stop.current?.(), [])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [said.length, busy])
  const ask = (q: string) => {
    const now = q.trim().slice(0, 300); if (!now || busy) return
    const was = said, next: Said[] = [...said, { who: 'user', text: now }]; setSaid(next); setText('')
    // The names go back along, so "the second one" still makes sense in the next question.
    const turns = next.slice(-11).map(s => ({ who: s.who, text: [s.text, ...(s.picks ?? []).map((p, i) => `${i + 1}. ${menu.dishes.find(d => d.id === p.dishId)?.name}`)].join('\n').slice(0, 600) }))
    void act(async () => { const a = await api<WaiterSays>(path, { turns, lang, ...eats }); setSaid([...next, { who: 'model', text: a.say, picks: a.picks }]) }).then(ok => { if (!ok) { setSaid(was); setText(now) } })
  }
  const hear = () => {
    if (ear) return stop.current?.()
    let heard = ''; setEar(true)
    stop.current = listen({ locale: localeOf(lang), onText: (x, final) => { heard = x; setText(x); if (final) ask(x) }, onEnd: why => { setEar(false); stop.current = null; if (why === 'blocked') toast(t('Allow the microphone for this page, or type instead.'), true); else if (!heard) toast(t('We did not hear anything. Try again.'), true) } })
  }
  return <div className="aw">
    <div className="aw-talk" role="log" aria-live="polite">
      {!said.length && <div className="aw-hello"><p>{t('Tell us what you feel like, in any language.')}</p><div className="chips">{IDEAS.map(i => <button type="button" key={i} onClick={() => ask(t(i))}>{t(i)}</button>)}</div></div>}
      {said.map((s, i) => s.who === 'user' ? <p key={i} className="aw-me" dir="auto">{s.text}</p> : <div key={i} className="aw-it"><p dir="auto">{s.text}</p>{!!s.picks?.length && <ul>{s.picks.flatMap((p, k) => { const d = menu.dishes.find(x => x.id === p.dishId); return d ? [<motion.li key={d.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.09 }}>
        <span className="aw-art"><DishPic dish={d} /></span><span className="grow"><b>{name(d)}</b><small dir="auto">{p.why}</small><span className="row">{p.size && <small>{any(p.size)}</small>}<Price d={d} h={happy} cur={cur} price={d.sizes.find(z => z.name === p.size)?.price ?? d.price} /></span></span>
        {d.soldOut ? <small className="sold">{t('Sold out')}</small> : <button type="button" className="add" disabled={adding.busy} aria-label={t('Add {dish}', { dish: name(d) })} onClick={() => void adding.act(() => onAdd([{ dish: d, size: p.size, qty: p.qty, note: '' }]), t('{dish} added', { dish: p.qty > 1 ? `${p.qty} × ${name(d)}` : name(d) }))}>{p.qty > 1 ? <b className="num">{p.qty}</b> : <Icon n="plus" />}</button>}
      </motion.li>] : [] })}</ul>}</div>)}
      {busy && <div className="aw-wait" role="status"><i /><i /><i /><span className="sr">{t('Looking at the menu')}</span></div>}
      <div ref={end} />
    </div>
    <div className="sheet-foot aw-foot"><form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(text) }}>
      <input aria-label={t('What do you feel like?')} dir="auto" maxLength={300} enterKeyHint="send" placeholder={t(ear ? 'Listening' : 'What do you feel like?')} value={text} onChange={e => setText(e.target.value)} />
      {canListen && !text.trim() || ear ? <IconButton n="mic" label={t(ear ? 'Stop listening' : 'Speak')} aria-pressed={ear} disabled={busy} onClick={hear} /> : <button type="submit" className="icon-btn aw-go" aria-label={t('Ask')} disabled={busy || !text.trim()}><Icon n="send" /></button>}
    </form><small className="dim">{t(away ? 'An AI answers here and can be wrong. For an allergy, please call the restaurant.' : 'An AI answers here and can be wrong. For an allergy, always ask the staff.')}</small></div>
  </div>
}
