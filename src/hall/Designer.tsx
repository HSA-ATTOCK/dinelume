import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as PE } from 'react'
import { clamp, PROP_DEFAULTS, TABLE_DEFAULTS, type FloorFinish, type FloorPlan, type FloorProp, type FloorTable, type PropKind, type TableShape as Shape } from '../../shared/floor.ts'
import { Button, Field, IconButton, Segments, Stepper, useToast } from '../lib/ui.tsx'
import { Hall } from './Hall.tsx'
import { PropShape, Room, TableShape } from './Plan2D.tsx'
import { PhotoTrace } from './PhotoTrace.tsx'
import './designer.css'

type Item = FloorTable | FloorProp
const isTable = (i: Item): i is FloorTable => 'seats' in i
const uid = () => Math.random().toString(36).slice(2, 10)
const r2 = (n: number) => Math.round(n * 100) / 100
const snap = (n: number) => Math.round(n * 10) / 10
export const nextLabel = (p: FloorPlan) => { const used = new Set(p.tables.map(t => t.label)); let n = 1; while (used.has(String(n))) n++; return String(n) }
export const newTable = (p: FloorPlan, shape: Shape, x: number, y: number): FloorTable => { const d = TABLE_DEFAULTS[shape]; return { id: uid(), label: nextLabel(p), shape, seats: d.seats, w: d.w, d: d.d, x: r2(clamp(x, 0.3, p.width - 0.3)), y: r2(clamp(y, 0.3, p.depth - 0.3)), rot: 0 } }

export function Designer({ plan: saved, onSave, busy }: { plan: FloorPlan; onSave: (p: FloorPlan) => Promise<boolean>; busy: boolean }) {
  const toast = useToast()
  const [plan, setPlan] = useState(saved), [past, setPast] = useState<FloorPlan[]>([]), [next, setNext] = useState<FloorPlan[]>([])
  const [sel, setSel] = useState<string | null>(null), [view, setView] = useState<'plan' | 'hall'>('plan'), [photo, setPhoto] = useState(false), [dirty, setDirty] = useState(false)
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ mode: 'move' | 'turn' | 'size'; dx: number; dy: number; before: FloorPlan; moved: boolean } | null>(null)
  const items: Item[] = useMemo(() => [...plan.props, ...plan.tables], [plan]), cur = items.find(i => i.id === sel)

  useEffect(() => { if (!dirty) setPlan(saved) }, [saved, dirty])
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [dirty])

  const commit = useCallback((p: FloorPlan, before = plan) => { setPast(h => [...h.slice(-60), before]); setNext([]); setPlan(p); setDirty(true) }, [plan])
  const patched = (p: FloorPlan, id: string, f: Partial<FloorTable & FloorProp>): FloorPlan => ({ ...p, tables: p.tables.map(t => t.id === id ? { ...t, ...f } as FloorTable : t), props: p.props.map(x => x.id === id ? { ...x, ...f } as FloorProp : x) })
  const patch = (f: Partial<FloorTable & FloorProp>) => sel && commit(patched(plan, sel, f))
  const undo = () => { const p = past.at(-1); if (p) { setNext(n => [plan, ...n]); setPast(h => h.slice(0, -1)); setPlan(p); setDirty(true) } }
  const redo = () => { const p = next[0]; if (p) { setPast(h => [...h, plan]); setNext(n => n.slice(1)); setPlan(p); setDirty(true) } }
  const remove = () => { if (sel) { commit({ ...plan, tables: plan.tables.filter(t => t.id !== sel), props: plan.props.filter(t => t.id !== sel) }); setSel(null) } }
  const free = () => {
    const spots = []
    for (let y = 1.2; y < plan.depth - 0.6; y += 0.6) for (let x = 1.2; x < plan.width - 0.6; x += 0.6) spots.push({ x, y, d: Math.min(9, ...items.filter(i => !('kind' in i && i.kind === 'rug')).map(i => Math.hypot(i.x - x, i.y - y) - Math.max(i.w, i.d) / 2)) - Math.hypot(x - plan.width / 2, y - plan.depth / 2) * 0.05 })
    return spots.sort((a, b) => b.d - a.d)[0] ?? { x: plan.width / 2, y: plan.depth / 2 }
  }
  const addTable = (s: Shape) => { const at = free(), t = newTable(plan, s, snap(at.x), snap(at.y)); commit({ ...plan, tables: [...plan.tables, t] }); setSel(t.id) }
  const addProp = (kind: PropKind) => {
    const d = PROP_DEFAULTS[kind], wall = ['window', 'door', 'art'].includes(kind), at = wall ? { x: plan.width / 2, y: 0.05 } : kind === 'rug' ? { x: plan.width / 2, y: plan.depth / 2 } : free()
    const p: FloorProp = { id: uid(), kind, w: d.w, d: d.d, x: snap(at.x), y: wall ? 0.05 : snap(at.y), rot: 0 }
    commit({ ...plan, props: kind === 'rug' ? [p, ...plan.props] : [...plan.props, p] }); setSel(p.id)
  }
  const copy = () => {
    if (!cur) return
    const at = { x: r2(clamp(cur.x + 0.6, 0, plan.width)), y: r2(clamp(cur.y + 0.6, 0, plan.depth)), id: uid() }
    commit(isTable(cur) ? { ...plan, tables: [...plan.tables, { ...cur, ...at, label: nextLabel(plan) }] } : { ...plan, props: [...plan.props, { ...cur, ...at }] }); setSel(at.id)
  }

  const point = (e: PE) => { const m = svg.current!.getScreenCTM()!.inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: p.x, y: p.y } }
  const down = (e: PE, i: Item, mode: 'move' | 'turn' | 'size') => {
    e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId); setSel(i.id)
    const p = point(e); drag.current = { mode, dx: i.x - p.x, dy: i.y - p.y, before: plan, moved: false }
  }
  const move = (e: PE) => {
    const g = drag.current; if (!g || !cur) return
    const p = point(e); g.moved = true
    if (g.mode === 'move') {
      let x = clamp(snap(p.x + g.dx), 0, plan.width), y = clamp(snap(p.y + g.dy), 0, plan.depth), rot = cur.rot
      // Doors, windows and art click onto the nearest wall.
      if (!isTable(cur) && ['window', 'door', 'art'].includes(cur.kind)) {
        const gaps = [[y, 0], [plan.depth - y, 0], [x, 90], [plan.width - x, 90]], k = gaps.indexOf([...gaps].sort((a, b) => a[0] - b[0])[0])
        if (gaps[k][0] < 0.6) { rot = gaps[k][1]; if (k === 0) y = 0.05; if (k === 1) y = plan.depth - 0.05; if (k === 2) x = 0.05; if (k === 3) x = plan.width - 0.05 }
      }
      setPlan(q => patched(q, cur.id, { x, y, rot }))
    } else if (g.mode === 'turn') {
      const a = (Math.atan2(p.y - cur.y, p.x - cur.x) * 180) / Math.PI + 90, rot = ((Math.round(a / (e.shiftKey ? 1 : 15)) * (e.shiftKey ? 1 : 15)) % 360 + 360) % 360
      setPlan(q => patched(q, cur.id, { rot }))
    } else {
      const a = (-cur.rot * Math.PI) / 180, dx = p.x - cur.x, dy = p.y - cur.y
      let w = clamp(snap(Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) * 2), 0.4, 12), d = clamp(snap(Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) * 2), isTable(cur) ? 0.4 : 0.1, 12)
      if (isTable(cur) && cur.shape === 'round') w = d = Math.max(w, d)
      setPlan(q => patched(q, cur.id, { w, d }))
    }
  }
  const up = () => { const g = drag.current; drag.current = null; if (g?.moved) { setPast(h => [...h.slice(-60), g.before]); setNext([]); setDirty(true) } }
  const keys = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
    if (!cur) return
    const s = e.shiftKey ? 0.5 : 0.1, by: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }
    if (by[e.key]) { e.preventDefault(); patch({ x: r2(clamp(cur.x + by[e.key][0], 0, plan.width)), y: r2(clamp(cur.y + by[e.key][1], 0, plan.depth)) }) }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
    if (e.key === 'r') patch({ rot: (cur.rot + 45) % 360 })
    if (e.key === 'Escape') setSel(null)
  }
  const save = async () => {
    const labels = plan.tables.map(t => t.label.trim().toLowerCase()), twice = labels.find((l, i) => labels.indexOf(l) !== i)
    if (labels.some(l => !l)) return toast('Every table needs a number or name.', true)
    if (twice) return toast(`Two tables are called ${twice}. Give each table its own number.`, true)
    if (await onSave(plan)) setDirty(false)
  }
  const size = (k: 'width' | 'depth') => (n: number) => { const p = { ...plan, [k]: n }; commit({ ...p, tables: p.tables.map(t => ({ ...t, x: Math.min(t.x, p.width), y: Math.min(t.y, p.depth) })), props: p.props.map(t => ({ ...t, x: Math.min(t.x, p.width), y: Math.min(t.y, p.depth) })) }) }
  const seats = plan.tables.reduce((s, t) => s + t.seats, 0)

  return (
    <div className="designer">
      <div className="designer-main">
        <div className="designer-bar">
          <Segments label="View" value={view} onChange={setView} options={[['plan', 'Arrange'], ['hall', '3D hall']]} />
          <IconButton n="undo" label="Undo" disabled={!past.length} onClick={undo} /><IconButton n="redo" label="Redo" disabled={!next.length} onClick={redo} />
          <span className="dim grow">{plan.tables.length} tables, {seats} seats</span>
          <Button icon="camera" onClick={() => setPhoto(true)}>Place from a photo</Button>
          <Button kind="main" disabled={!dirty || busy} onClick={save}>{dirty ? 'Save hall' : 'Saved'}</Button>
        </div>
        <div className="designer-canvas" onKeyDown={keys}>
          {view === 'hall' ? <Hall plan={plan} selected={sel} onSelect={setSel} /> :
            <svg ref={svg} tabIndex={0} viewBox={`-0.7 -0.7 ${plan.width + 1.4} ${plan.depth + 1.4}`} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerDown={() => setSel(null)} aria-label="Hall plan. Select an item, then use the arrow keys to move it and R to turn it.">
              <defs><pattern id="metre" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#fff" strokeOpacity=".12" strokeWidth=".02" /></pattern></defs>
              <Room plan={plan} /><rect width={plan.width} height={plan.depth} fill="url(#metre)" />
              {plan.props.map(p => <g key={p.id} className="grab" onPointerDown={e => down(e, p, 'move')}><PropShape p={p} wall={plan.wall} /></g>)}
              {plan.tables.map(t => <g key={t.id} className="grab" onPointerDown={e => down(e, t, 'move')}><circle cx={t.x} cy={t.y} r={Math.max(t.w, t.d) / 2 + 0.35} fill="transparent" /><TableShape t={t} /></g>)}
              {cur && <g transform={`translate(${cur.x} ${cur.y}) rotate(${cur.rot})`}>
                <rect x={-cur.w / 2 - 0.12} y={-cur.d / 2 - 0.12} width={cur.w + 0.24} height={cur.d + 0.24} rx={0.14} fill="none" stroke="#fff" strokeWidth={0.05} strokeDasharray=".16 .1" pointerEvents="none" />
                <path d={`M0 ${-cur.d / 2 - 0.12}v-.45`} stroke="#fff" strokeWidth={0.05} />
                <circle className="grab" cy={-cur.d / 2 - 0.72} r={0.2} fill="#ffb52e" stroke="#1d0f1a" strokeWidth={0.04} onPointerDown={e => down(e, cur, 'turn')}><title>Drag to turn</title></circle>
                <rect className="size" x={cur.w / 2 - 0.02} y={cur.d / 2 - 0.02} width={0.32} height={0.32} rx={0.08} fill="#fff" stroke="#1d0f1a" strokeWidth={0.04} onPointerDown={e => down(e, cur, 'size')}><title>Drag to resize</title></rect>
              </g>}
            </svg>}
        </div>
      </div>

      <aside className="designer-side">
        {cur ? <section className="stack">
          <div className="row between"><h3>{isTable(cur) ? `Table ${cur.label}` : PROP_DEFAULTS[cur.kind].name}</h3><div className="row" style={{ gap: 0 }}><IconButton n="rotate" label="Turn 45 degrees" onClick={() => patch({ rot: (cur.rot + 45) % 360 })} /><IconButton n="copy" label="Duplicate" onClick={copy} /><IconButton n="trash" label="Delete" onClick={remove} /></div></div>
          {isTable(cur) ? <>
            <Field label="Number or name"><input value={cur.label} maxLength={6} onChange={e => patch({ label: e.target.value })} /></Field>
            <div className="row between"><b>Seats</b><Stepper label="Seats" value={cur.seats} max={30} onChange={n => patch({ seats: n })} /></div>
            <Field label="Shape"><select value={cur.shape} onChange={e => { const s = e.target.value as Shape; patch({ shape: s, ...(s === 'round' || s === 'square' ? { d: cur.w } : {}) }) }}>{Object.entries(TABLE_DEFAULTS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field>
          </> : ['kitchen', 'bar', 'wc', 'stairs'].includes(cur.kind) && <Field label="Label on the plan"><input maxLength={24} value={cur.label ?? ''} placeholder={PROP_DEFAULTS[cur.kind].name} onChange={e => patch({ label: e.target.value || undefined })} /></Field>}
          <div className="fields two">
            <Field label="Length (m)"><input type="number" step={0.1} min={0.1} max={20} value={cur.w} onChange={e => { const n = +e.target.value; if (n > 0) patch({ w: clamp(n, isTable(cur) ? 0.4 : 0.05, 12) }) }} /></Field>
            <Field label="Width (m)"><input type="number" step={0.1} min={0.1} max={20} value={cur.d} onChange={e => { const n = +e.target.value; if (n > 0) patch({ d: clamp(n, isTable(cur) ? 0.4 : 0.05, 12) }) }} /></Field>
          </div>
          <Button onClick={() => setSel(null)}>Done</Button>
        </section> : <>
          <section className="stack"><h3>Add a table</h3><div className="adders">{(Object.keys(TABLE_DEFAULTS) as Shape[]).map(s => { const d = TABLE_DEFAULTS[s]; return <button type="button" key={s} onClick={() => addTable(s)}><svg viewBox="-1.35 -1.05 2.7 2.1" aria-hidden="true"><TableShape t={{ id: s, label: '', shape: s, seats: d.seats, x: 0, y: 0, w: d.w, d: d.d, rot: 0 }} /></svg>{d.name}</button> })}</div></section>
          <section className="stack"><h3>Add to the room</h3><div className="chips">{(Object.keys(PROP_DEFAULTS) as PropKind[]).map(k => <button type="button" key={k} onClick={() => addProp(k)}>{PROP_DEFAULTS[k].name}</button>)}</div></section>
          <section className="stack"><h3>The room</h3>
            <div className="row between"><span>Length, {plan.width} m</span><Stepper label="Room length" min={3} max={60} value={plan.width} onChange={size('width')} /></div>
            <div className="row between"><span>Depth, {plan.depth} m</span><Stepper label="Room depth" min={3} max={60} value={plan.depth} onChange={size('depth')} /></div>
            <Field label="Floor"><select value={plan.finish} onChange={e => commit({ ...plan, finish: e.target.value as FloorFinish })}>{[['wood', 'Wood'], ['tile', 'Checkered tile'], ['marble', 'Marble'], ['concrete', 'Concrete'], ['carpet', 'Carpet']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
            <Field label="Wall colour"><input type="color" value={plan.wall} onChange={e => commit({ ...plan, wall: e.target.value })} /></Field>
          </section>
        </>}
      </aside>
      <PhotoTrace open={photo} plan={plan} onClose={() => setPhoto(false)} onApply={p => { commit(p); setPhoto(false); setView('plan'); toast('Tables placed. Drag any that need a nudge, then save.') }} />
    </div>
  )
}
