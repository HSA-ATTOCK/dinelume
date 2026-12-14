import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DISHES } from './dishes.js'
import type { Stage } from './stage.js'
import './food.css'

export interface ShowItem { scene: string; word: string; name: string; text: string; price: string }

/** Dishes that burst open one after another while the page scrolls. Draws nothing while it is off screen. */
export function FoodShow({ items, children, action, label, id, onFail }: { items: ShowItem[]; children?: ReactNode; action?: ReactNode; label: string; id?: string; onFail?: () => void }) {
  const box = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null), word = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), last = useRef(0), fail = useRef(onFail)
  const [at, setAt] = useState(0), [on, setOn] = useState(false), [near, setNear] = useState(false), still = matchMedia('(prefers-reduced-motion: reduce)').matches
  fail.current = onFail
  const now = Math.min(at, items.length - 1), item = items[now], look = DISHES[item.scene], ids = items.map(x => x.scene).join()

  useEffect(() => { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { setNear(true); o.disconnect() } }, { rootMargin: '60% 0px' }); o.observe(box.current!); return () => o.disconnect() }, [])
  useEffect(() => {
    if (!near) return
    let gone = false, off = () => {}
    const canvas = document.createElement('canvas'); host.current!.append(canvas)
    import('./stage.js').then(({ createStage }) => {
      if (gone) return
      const s = createStage(canvas, { still }); stage.current = s
      const o = new IntersectionObserver(e => s.pause(!e.at(-1)!.isIntersecting)); o.observe(canvas)
      const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') s.point(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1) }
      addEventListener('pointermove', move); off = () => { o.disconnect(); removeEventListener('pointermove', move); s.dispose() }
      void s.show(ids.split(',')[last.current] ?? ids.split(',')[0]).then(() => { if (!gone) { setOn(true); s.warm(ids.split(',')) } })
    }).catch(() => { if (!gone) fail.current?.() })
    return () => { gone = true; stage.current = null; setOn(false); off(); canvas.remove() }
  }, [near, ids, still])
  useEffect(() => { const way = now >= last.current ? 1 : -1; last.current = now; void stage.current?.show(item.scene, way) }, [now, item.scene])

  // The page scrolls as usual. How far it is through this section decides the dish.
  useEffect(() => {
    const f = () => { const b = box.current; if (!b) return; const r = b.getBoundingClientRect(), step = (r.height - innerHeight) / Math.max(1, items.length - 1); setAt(items.length < 2 ? 0 : Math.max(0, Math.min(items.length - 1, Math.round(-r.top / step)))) }
    f(); addEventListener('scroll', f, { passive: true }); addEventListener('resize', f); return () => { removeEventListener('scroll', f); removeEventListener('resize', f) }
  }, [items.length])
  const go = (i: number) => { const r = box.current!.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + i * (r.height - innerHeight) / Math.max(1, items.length - 1), behavior: still ? 'auto' : 'smooth' }) }

  useEffect(() => {
    const w = word.current!, fit = () => { w.style.fontSize = '100px'; const wide = innerWidth, px = Math.min(innerHeight * .27, wide * (wide < 760 ? .92 : .62) / (w.scrollWidth || 1) * 100); w.style.fontSize = px + 'px' }
    fit(); void document.fonts.load("800 40px 'Unbounded Variable'").then(fit); addEventListener('resize', fit); return () => removeEventListener('resize', fit)
  }, [item.word])

  return <section ref={box} id={id} className={`food ${on ? 'on' : ''}`} aria-label={label} style={{ '--n': items.length, '--t': look.tone, '--g': look.glow } as CSSProperties}>
    <div className="food-stage">
      <div className="food-glow" /><div ref={host} className="food-canvas" aria-hidden="true" onClick={() => stage.current?.replay()} />
      {children}
      <div className="food-info" key={'i' + now}><h2>{item.name}</h2>{item.text && <p>{item.text}</p>}<strong>{item.price}</strong></div>
      {items.length > 1 && <div className="food-list" role="group" aria-label="Dishes">{items.map((x, i) => <button type="button" key={x.name} aria-current={i === now || undefined} onClick={() => go(i)}><span>{x.name}</span></button>)}</div>}
      <div ref={word} className="food-word" aria-hidden="true" key={'w' + now}>{[...item.word].map((c, i) => <span key={i}><i style={{ '--i': i } as CSSProperties}>{c}</i></span>)}</div>
      <div className="food-foot">{action ?? <span>{now < items.length - 1 ? 'Scroll for the next dish' : ''}</span>}{!still && <button type="button" onClick={() => stage.current?.replay()}>Play again</button>}</div>
    </div>
  </section>
}
