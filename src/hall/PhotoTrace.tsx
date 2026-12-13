import { useEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react'
import { clamp, homography, TABLE_DEFAULTS, type FloorPlan, type FloorTable, type Pt, type TableShape as Shape } from '../../shared/floor.ts'
import { Button, Field, Segments, Sheet, Stepper, useToast } from '../lib/ui.tsx'
import { Plan2D } from './Plan2D.tsx'
import { newTable } from './Designer.tsx'

const CORNERS = ['Back left', 'Back right', 'Front right', 'Front left']
const start = (w: number, h: number): Pt[] => [{ x: w * 0.25, y: h * 0.45 }, { x: w * 0.75, y: h * 0.45 }, { x: w * 1.02, y: h * 0.98 }, { x: w * -0.02, y: h * 0.98 }]

/** Marks the floor on a hall photo, then turns taps on the photo into real positions. The photo never leaves the device. */
export function PhotoTrace({ open, plan, onClose, onApply }: { open: boolean; plan: FloorPlan; onClose: () => void; onApply: (p: FloorPlan) => void }) {
  const toast = useToast(), svg = useRef<SVGSVGElement>(null), held = useRef<number | null>(null)
  const [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null), [pts, setPts] = useState<Pt[]>([]), [step, setStep] = useState<'floor' | 'tables'>('floor')
  const [W, setW] = useState(plan.width), [H, setH] = useState(plan.depth), [shape, setShape] = useState<Shape>('round'), [seats, setSeats] = useState(4), [placed, setPlaced] = useState<FloorTable[]>([])
  useEffect(() => { if (open) { setW(plan.width); setH(plan.depth); setPlaced([]); setStep('floor') } }, [open])
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url) }, [img])

  const room = useMemo<Pt[]>(() => [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], [W, H])
  const toRoom = useMemo(() => (pts.length ? homography(pts, room) : null), [pts, room]), toPhoto = useMemo(() => (pts.length ? homography(room, pts) : null), [pts, room])
  const draft: FloorPlan = { ...plan, width: W, depth: H, tables: placed, props: plan.props.map(p => ({ ...p, x: p.x >= plan.width - 0.5 ? W - (plan.width - p.x) : Math.min(p.x, W), y: p.y >= plan.depth - 0.5 ? H - (plan.depth - p.y) : Math.min(p.y, H) })) }

  const load = (f?: File) => {
    if (!f) return
    const url = URL.createObjectURL(f), i = new Image()
    i.onload = () => { const k = 1000 / i.naturalWidth, h = i.naturalHeight * k; setImg({ url, w: 1000, h }); setPts(start(1000, h)); setPlaced([]); setStep('floor') }
    i.onerror = () => { URL.revokeObjectURL(url); toast('That file is not a photo we can read.', true) }
    i.src = url
  }
  const at = (e: PE): Pt => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return { x: p.x, y: p.y } }
  const m = img ? img.w * 0.14 : 0
  const move = (e: PE) => { const i = held.current; if (i === null || !img) return; const p = at(e); setPts(q => q.map((o, k) => (k === i ? { x: clamp(p.x, -m, img.w + m), y: clamp(p.y, -m, img.h + m) } : o))) }
  const tap = (e: PE) => {
    if (step !== 'tables' || !toRoom) return
    const p = toRoom(at(e))
    if (!(p.x >= -0.3 && p.x <= W + 0.3 && p.y >= -0.3 && p.y <= H + 0.3)) return toast('That spot is outside the floor you marked.', true)
    setPlaced(l => [...l, { ...newTable(draft, shape, p.x, p.y), seats }])
  }
  const line = (a: Pt, b: Pt) => { const p = toPhoto!(a), q = toPhoto!(b); return `M${p.x} ${p.y}L${q.x} ${q.y}` }
  const pick = (s: Shape) => { setShape(s); setSeats(TABLE_DEFAULTS[s].seats) }

  return (
    <Sheet open={open} onClose={onClose} title="Place tables from a photo" wide>
      {!img ? <label className="drop">
        <input type="file" accept="image/*" className="sr" onChange={e => load(e.target.files?.[0])} />
        <b>Choose a photo of the hall</b><span>Stand in a corner or on a chair so most of the floor is visible. The photo stays on this device.</span>
      </label> : <div className="stack">
        <p className="dim">{step === 'floor' ? 'Drag the four dots to the corners of the floor. If a corner is hidden or cut off, place the dot where it would be, even outside the photo. The grid should lie flat on the floor.' : 'Choose a table type, then tap the photo where the middle of each table meets the floor.'}</p>
        <svg ref={svg} className="trace" viewBox={`${-m} ${-m} ${img.w + 2 * m} ${img.h + 2 * m}`} onPointerMove={move} onPointerUp={() => { held.current = null }} onPointerCancel={() => { held.current = null }} onClick={e => tap(e as unknown as PE)} role="application" aria-label="Hall photo">
          <image href={img.url} width={img.w} height={img.h} />
          {toPhoto && <g stroke="#ffb52e" strokeWidth="2.5" fill="none" opacity=".85" pointerEvents="none">{Array.from({ length: Math.floor(W) + 1 }, (_, i) => <path key={'x' + i} d={line({ x: i, y: 0 }, { x: i, y: H })} />)}{Array.from({ length: Math.floor(H) + 1 }, (_, i) => <path key={'y' + i} d={line({ x: 0, y: i }, { x: W, y: i })} />)}</g>}
          {step === 'floor' ? pts.map((p, i) => <g key={i} transform={`translate(${p.x} ${p.y})`} style={{ cursor: 'grab', touchAction: 'none' }} onPointerDown={e => { held.current = i; svg.current!.setPointerCapture(e.pointerId) }}><circle r="46" fill="transparent" /><circle r="19" fill="#ff5a2b" stroke="#fff" strokeWidth="5" /><text y={i < 2 ? -32 : 52} textAnchor="middle" fontSize="27" fontWeight="700" fill="#fff" stroke="#1d0f1a" strokeWidth="7" paintOrder="stroke">{CORNERS[i]}</text></g>)
            : toPhoto && placed.map(t => { const p = toPhoto(t); return <g key={t.id} transform={`translate(${p.x} ${p.y})`} onClick={e => { e.stopPropagation(); setPlaced(l => l.filter(x => x.id !== t.id)) }} style={{ cursor: 'pointer' }}><circle r="27" fill="#ff5a2b" stroke="#fff" strokeWidth="4" /><text y="10" textAnchor="middle" fontSize="28" fontWeight="800" fill="#1d0f1a">{t.label}</text><title>Tap to remove</title></g> })}
        </svg>
        {step === 'floor' ? <>
          <div className="fields two"><Field label="Back wall length (m)" hint="Rough is fine. Count your steps."><input type="number" min={3} max={60} step={0.5} value={W} onChange={e => setW(clamp(+e.target.value || 3, 3, 60))} /></Field><Field label="Room depth (m)" hint="From the back wall to the front"><input type="number" min={3} max={60} step={0.5} value={H} onChange={e => setH(clamp(+e.target.value || 3, 3, 60))} /></Field></div>
          <div className="row wrap"><label className="btn btn-ghost"><input type="file" accept="image/*" className="sr" onChange={e => load(e.target.files?.[0])} />Use another photo</label><Button kind="main" className="grow" disabled={!toRoom} onClick={() => setStep('tables')}>The grid fits the floor</Button></div>
        </> : <>
          <div className="row wrap between"><Segments label="Table type" value={shape} onChange={pick} options={(Object.keys(TABLE_DEFAULTS) as Shape[]).map(s => [s, TABLE_DEFAULTS[s].name] as const)} /><div className="row"><b>Seats</b><Stepper label="Seats" value={seats} max={30} onChange={setSeats} /></div></div>
          <div className="trace-mini"><Plan2D plan={draft} /><p className="dim">{placed.length ? `${placed.length} placed. Tap a dot on the photo to remove it. This replaces the ${plan.tables.length} tables on your map now, and nothing changes for guests until you save.` : 'Your plan fills in here as you tap.'}</p></div>
          <div className="row wrap"><Button kind="ghost" onClick={() => setStep('floor')}>Adjust the floor</Button><Button kind="main" className="grow" disabled={!placed.length} onClick={() => onApply({ ...draft, tables: placed.map(t => ({ ...t, id: plan.tables.find(x => x.label === t.label)?.id ?? t.id })) })}>Use these {placed.length || ''} tables</Button></div>
        </>}
      </div>}
    </Sheet>
  )
}
