import { useEffect, useRef, useState } from 'react'
import type { Order } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { canListen, listen, localeOf, speak } from '../lib/voice.ts'
import { understand } from './spoken.ts'

const dishes = (o: Order, station?: string) => o.items.filter(i => i.status === 'cooking' && (!station || i.station === station)).map(i => `${i.qty} ${i.name}${i.size ? `, ${i.size}` : ''}${i.note ? `, ${i.note}` : ''}`).join('. ')
/** Reads new tickets aloud and listens for "order 12 ready". It does not listen while it talks, so it never obeys its own voice. */
export function useHandsFree(orders: Order[], station: string | undefined, place: (o: Order) => string, tables: (o: Order) => string[]) {
  const [on, setOn] = useState(false), [line, setLine] = useState(''), [deaf, setDeaf] = useState(!canListen)
  const known = useRef(new Set<string>()), last = useRef<Promise<unknown>>(Promise.resolve()), talking = useRef(0), live = useRef(false), now = useRef({ orders, station, place, tables }); now.current = { orders, station, place, tables }
  const tell = (text: string) => {
    talking.current++
    last.current = last.current.then(() => live.current ? speak(text) : undefined).then(() => new Promise(r => setTimeout(r, 600))).then(() => { talking.current-- })
  }
  const ids = orders.map(o => o.id).join()
  useEffect(() => { for (const o of orders) if (!known.current.has(o.id)) { known.current.add(o.id); const t = dishes(o, station); if (on && t) tell(`Order ${o.number}. ${place(o)}. ${t}.`) } }, [ids, on])
  useEffect(() => {
    if (!on) return
    live.current = true; tell(canListen ? 'I am listening.' : 'I will read new tickets.')
    const answer = (t: string) => { setLine(t); tell(t) }
    const hear = (text: string, final: boolean) => {
      if (!final || talking.current) return
      const c = understand(text); if (!c) return
      const { orders, station, place, tables } = now.current, name = `${c.table ? 'table' : 'order'} ${c.n}`, o = orders.find(o => (c.table ? tables(o).includes(String(c.n)) : o.number === c.n) && dishes(o, station))
      if (!o) return answer(`I do not see ${name} here.`)
      if (c.do === 'read') return answer(`Order ${o.number}. ${place(o)}. ${dishes(o, station)}.`)
      void (c.do === 'delay' ? api(`/staff/order/${o.id}/delay`, { minutes: c.minutes }) : api(`/staff/order/${o.id}/items`, { from: 'cooking', station })).then(() => answer(c.do === 'delay' ? `Okay, ${c.minutes} more for ${name}.` : `Okay, ${name}.`), () => answer('That did not work. Please tap it.'))
    }
    const stop = canListen ? listen({ locale: localeOf(''), keep: true, onText: hear, onEnd: why => { if (why === 'blocked') setDeaf(true) } }) : () => {}
    // A screen that goes dark stops listening.
    let lock: { release(): Promise<void> } | null = null, gone = false
    const awake = () => { if (!document.hidden) void (navigator as any).wakeLock?.request('screen').then((l: NonNullable<typeof lock>) => { if (gone) void l.release(); else lock = l }, () => {}) }
    awake(); document.addEventListener('visibilitychange', awake)
    return () => { live.current = false; gone = true; stop(); speechSynthesis.cancel(); void lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', awake) }
  }, [on])
  return { on, deaf, line, turn: (v: boolean) => { setLine(''); setDeaf(!canListen); setOn(v) } }
}
