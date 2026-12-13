// Everything on a floor plan is in metres. x runs left to right, y runs from the back of the room to the front.
export type TableShape = 'round' | 'square' | 'rect' | 'booth'
export type PropKind = 'wall' | 'window' | 'door' | 'kitchen' | 'bar' | 'plant' | 'pillar' | 'sofa' | 'rug' | 'stairs' | 'art' | 'wc'
export type FloorFinish = 'wood' | 'tile' | 'marble' | 'concrete' | 'carpet'

export interface FloorTable { id: string; label: string; shape: TableShape; seats: number; x: number; y: number; w: number; d: number; rot: number }
export interface FloorProp { id: string; kind: PropKind; x: number; y: number; w: number; d: number; rot: number; label?: string }
export interface FloorPlan { width: number; depth: number; finish: FloorFinish; wall: string; tables: FloorTable[]; props: FloorProp[] }
export interface Pt { x: number; y: number }

export const PROP_DEFAULTS: Record<PropKind, { name: string; w: number; d: number }> = {
  wall: { name: 'Wall', w: 3, d: 0.15 }, window: { name: 'Window', w: 2, d: 0.15 }, door: { name: 'Door', w: 1.2, d: 0.15 },
  kitchen: { name: 'Kitchen', w: 4, d: 1.4 }, bar: { name: 'Bar counter', w: 3, d: 0.7 }, plant: { name: 'Plant', w: 0.5, d: 0.5 },
  pillar: { name: 'Pillar', w: 0.45, d: 0.45 }, sofa: { name: 'Sofa', w: 1.8, d: 0.7 }, rug: { name: 'Rug', w: 2.6, d: 1.8 },
  stairs: { name: 'Stairs', w: 1.2, d: 2.4 }, art: { name: 'Wall art', w: 1.2, d: 0.08 }, wc: { name: 'Restroom', w: 1.6, d: 1.4 },
}
export const TABLE_DEFAULTS: Record<TableShape, { name: string; w: number; d: number; seats: number }> = {
  round: { name: 'Round table', w: 1.1, d: 1.1, seats: 4 }, square: { name: 'Square table', w: 0.85, d: 0.85, seats: 2 },
  rect: { name: 'Long table', w: 1.8, d: 0.9, seats: 6 }, booth: { name: 'Booth', w: 1.3, d: 0.8, seats: 4 },
}

export interface Chair { x: number; y: number; rot: number }
const GAP = 0.26

/** Chair positions relative to the table centre, before the table's own rotation. rot faces the chair towards the table. */
export function chairs(t: Pick<FloorTable, 'shape' | 'seats' | 'w' | 'd'>): Chair[] {
  const out: Chair[] = []
  if (t.shape === 'round') {
    for (let i = 0; i < t.seats; i++) {
      const a = (i / t.seats) * Math.PI * 2 + Math.PI / 2
      out.push({ x: Math.cos(a) * (t.w / 2 + GAP), y: Math.sin(a) * (t.d / 2 + GAP), rot: (a * 180) / Math.PI - 90 })
    }
    return out
  }
  const ends = t.shape === 'booth' ? 0 : t.shape === 'square' ? (t.seats >= 4 ? 2 : 0) : t.seats >= 6 ? 2 : 0
  const sides = t.seats - ends
  const front = Math.ceil(sides / 2), back = sides - front
  const row = (n: number, y: number, rot: number) => {
    for (let i = 0; i < n; i++) out.push({ x: ((i + 0.5) / n - 0.5) * t.w, y, rot })
  }
  row(front, t.d / 2 + GAP, 0)
  row(back, -t.d / 2 - GAP, 180)
  if (ends) out.push({ x: -t.w / 2 - GAP, y: 0, rot: 90 }, { x: t.w / 2 + GAP, y: 0, rot: -90 })
  return out
}

/** Perspective transform taking the four src points onto the four dst points. */
export function homography(src: Pt[], dst: Pt[]): ((p: Pt) => Pt) | null {
  const m: number[][] = []
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i]
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v])
  }
  for (let c = 0; c < 8; c++) {
    let p = c
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r
    if (Math.abs(m[p][c]) < 1e-9) return null
    ;[m[c], m[p]] = [m[p], m[c]]
    for (let r = 0; r < 8; r++) {
      if (r === c) continue
      const f = m[r][c] / m[c][c]
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k]
    }
  }
  const h = m.map((r, i) => r[8] / r[i])
  return ({ x, y }) => {
    const w = h[6] * x + h[7] * y + 1
    return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w }
  }
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const tb = (label: string, shape: TableShape, seats: number, x: number, y: number, rot = 0, w?: number, d?: number): FloorTable => ({
  id: 't' + label, label, shape, seats, x, y, rot, w: w ?? TABLE_DEFAULTS[shape].w, d: d ?? TABLE_DEFAULTS[shape].d,
})
const pr = (id: string, kind: PropKind, x: number, y: number, rot = 0, w?: number, d?: number, label?: string): FloorProp => ({
  id, kind, x, y, rot, w: w ?? PROP_DEFAULTS[kind].w, d: d ?? PROP_DEFAULTS[kind].d, ...(label ? { label } : {}),
})

export const SAMPLE_PLAN: FloorPlan = {
  width: 14, depth: 10, finish: 'wood', wall: '#5b2e3d',
  tables: [
    tb('1', 'booth', 4, 1.35, 3.1, 90), tb('2', 'booth', 4, 1.35, 5.2, 90), tb('3', 'booth', 4, 1.35, 7.3, 90),
    tb('4', 'round', 4, 4.4, 3.6), tb('5', 'round', 4, 7, 3.6), tb('6', 'round', 4, 9.6, 3.6),
    tb('7', 'rect', 8, 5.6, 6.1, 0, 2.6, 1), tb('8', 'round', 6, 9.3, 6.2, 0, 1.45, 1.45),
    tb('9', 'square', 2, 4, 8.6), tb('10', 'square', 2, 6, 8.6), tb('11', 'square', 2, 8, 8.6), tb('12', 'round', 4, 12.3, 8.1),
  ],
  props: [
    pr('k', 'kitchen', 7, 0.8, 0, 5.4, 1.3), pr('b', 'bar', 12.6, 4, 90, 4.2, 0.75), pr('wc', 'wc', 12.9, 0.85, 0, 1.8, 1.4),
    pr('d', 'door', 10.6, 9.95, 0, 1.5), pr('w1', 'window', 0.05, 3.1, 90, 1.6), pr('w2', 'window', 0.05, 5.2, 90, 1.6), pr('w3', 'window', 0.05, 7.3, 90, 1.6),
    pr('a1', 'art', 2.4, 0.05), pr('r', 'rug', 5.6, 6.1, 0, 4.4, 2.8), pr('p1', 'plant', 0.6, 0.6), pr('p2', 'plant', 0.6, 9.3), pr('p3', 'plant', 13.3, 9.4),
    pr('c1', 'pillar', 3, 5), pr('c2', 'pillar', 11.1, 5),
  ],
}
export const CAFE_PLAN: FloorPlan = {
  width: 9, depth: 7, finish: 'tile', wall: '#31504a',
  tables: [tb('1', 'square', 2, 1.4, 2.6), tb('2', 'square', 2, 1.4, 4.4), tb('3', 'round', 4, 4.2, 3.3), tb('4', 'round', 4, 4.2, 5.4), tb('5', 'rect', 6, 7, 4.6, 90)],
  props: [pr('k', 'kitchen', 4.5, 0.7, 0, 3.4, 1.1), pr('d', 'door', 7.6, 6.95), pr('w1', 'window', 0.05, 2.6, 90, 1.5), pr('w2', 'window', 0.05, 4.4, 90, 1.5), pr('p1', 'plant', 0.6, 6.4)],
}
export const BLANK_PLAN: FloorPlan = { width: 10, depth: 8, finish: 'wood', wall: '#4a3a4c', tables: [], props: [] }
