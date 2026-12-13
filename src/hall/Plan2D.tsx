import { chairs, type FloorPlan, type FloorProp, type FloorTable } from '../../shared/floor.ts'
import { TONE_COLOR, type Tone } from '../../shared/types.ts'

const FLOOR = { wood: '#4a2c2a', tile: '#3b2f39', marble: '#756a73', concrete: '#4a434a', carpet: '#4b1f33' }
export function TableShape({ t, color = '#f6ece6', selected, sub }: { t: FloorTable; color?: string; selected?: boolean; sub?: string }) {
  const edge = { fill: '#a36a4b', stroke: selected ? '#fff' : color, strokeWidth: selected ? 0.1 : 0.06 }
  return <g transform={`translate(${t.x} ${t.y})`}>
    <g transform={`rotate(${t.rot})`}>
      {t.shape === 'booth' ? [-1, 1].map(s => <rect key={s} x={-t.w / 2 - 0.1} y={s > 0 ? t.d / 2 + 0.05 : -t.d / 2 - 0.55} width={t.w + 0.2} height={0.5} rx={0.12} fill="#8f3a51" />)
        : chairs(t).map((c, i) => <rect key={i} x={-0.21} y={-0.2} width={0.42} height={0.4} rx={0.1} fill="#7a5560" transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`} />)}
      {t.shape === 'round' ? <ellipse rx={t.w / 2} ry={t.d / 2} {...edge} /> : <rect x={-t.w / 2} y={-t.d / 2} width={t.w} height={t.d} rx={0.08} {...edge} />}
    </g>
    <text textAnchor="middle" y={sub ? 0.02 : 0.13} fontSize={t.label.length > 3 ? 0.24 : 0.38} fontWeight="700" fill="#fff" fontFamily="'Unbounded Variable'">{t.label}</text>
    {sub && <text textAnchor="middle" y={0.3} fontSize={0.21} fontWeight="600" fill="#fff">{sub}</text>}
  </g>
}
const NAMES: Partial<Record<FloorProp['kind'], string>> = { kitchen: 'Kitchen', bar: 'Bar', stairs: 'Stairs', wc: 'WC' }
export function PropShape({ p, wall }: { p: FloorProp; wall: string }) {
  const fill = { wall, window: '#7c8cff', door: '#ffcf99', kitchen: '#ff7a3a', bar: '#c98a5c', plant: '#3f9f63', pillar: '#8c6470', sofa: '#8f3a51', rug: '#8a2f3f', stairs: '#9a7a78', art: '#e6b77d', wc: '#8d89c9' }[p.kind]
  const text = p.label || NAMES[p.kind]
  return <g transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`}>
    {p.kind === 'plant' || p.kind === 'pillar' ? <ellipse rx={p.w / 2} ry={p.d / 2} fill={fill} /> : <rect x={-p.w / 2} y={-p.d / 2} width={p.w} height={p.d} rx={0.06} fill={fill} opacity={p.kind === 'rug' ? 0.55 : 1} />}
    {p.kind === 'stairs' && [1, 2, 3, 4, 5].map(i => <path key={i} d={`M${-p.w / 2} ${-p.d / 2 + (i * p.d) / 6}h${p.w}`} stroke="#0005" strokeWidth={0.04} />)}
    {text && <text textAnchor="middle" y={0.1} fontSize={0.28} fontWeight="650" fill="#1d0f1a">{text}</text>}
  </g>
}
export const Room = ({ plan }: { plan: FloorPlan }) => <rect x={0} y={0} width={plan.width} height={plan.depth} fill={FLOOR[plan.finish]} stroke={plan.wall} strokeWidth={0.2} />

export function Plan2D({ plan, looks, selected, onSelect, className }: { plan: FloorPlan; looks?: Record<string, { tone: Tone; sub?: string; dim?: boolean }>; selected?: string | null; onSelect?: (id: string) => void; className?: string }) {
  return <svg className={`plan2d ${className ?? ''}`} viewBox={`-0.4 -0.4 ${plan.width + 0.8} ${plan.depth + 0.8}`} role="img" aria-label="Floor plan">
    <Room plan={plan} />
    {plan.props.map(p => <PropShape key={p.id} p={p} wall={plan.wall} />)}
    {plan.tables.map(t => { const l = looks?.[t.id]; return <g key={t.id} onClick={onSelect && (() => onSelect(t.id))} opacity={l?.dim ? 0.4 : 1} style={{ cursor: onSelect ? 'pointer' : undefined }}><TableShape t={t} color={TONE_COLOR[l?.tone ?? 'free']} selected={selected === t.id} sub={l?.sub} /></g> })}
  </svg>
}
