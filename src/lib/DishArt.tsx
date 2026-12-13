import { useId } from 'react'
import type { Art, Dish } from '../../shared/types.ts'

// Dishes drawn from above, so a menu looks complete before any photo is taken.
export const ART_KINDS = ['curry', 'rice', 'bread', 'skewer', 'salad', 'soup', 'drink', 'cup', 'dessert'] as const
const rng = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647
const h = (hue: number, s: number, l: number) => `hsl(${hue} ${s}% ${l}%)`

function Garnish({ n, r, seed, colors }: { n: number; r: number; seed: number; colors: string[] }) {
  const f = rng(seed)
  return <>{Array.from({ length: n }, (_, i) => {
    const a = f() * 6.28, d = Math.sqrt(f()) * r, x = 50 + Math.cos(a) * d, y = 50 + Math.sin(a) * d, rot = f() * 360, c = colors[i % colors.length]
    return i % 3 ? <ellipse key={i} cx={x} cy={y} rx={2.6} ry={1.3} fill={c} transform={`rotate(${rot} ${x} ${y})`} /> : <circle key={i} cx={x} cy={y} r={1.5} fill={c} />
  })}</>
}
export function DishArt({ art, size }: { art: Art; size?: number | string }) {
  const u = useId(), q = art.hue, seed = 11 + Math.round(q * 37) + art.kind.length * 101, g = `url(#${u}f)`
  const leaf = ['#4fae5c', '#2f8a46', '#8fd07a']
  const bowl = (inner: React.ReactNode) => <><circle cx="50" cy="50" r="43" fill="#2a1f2b" /><circle cx="50" cy="50" r="43" fill={`url(#${u}p)`} /><circle cx="50" cy="50" r="35.5" fill="#140c13" /><circle cx="50" cy="50" r="34" fill={g} />{inner}<path d="M20 38A34 34 0 0 1 45 16.5" stroke="#fff" strokeOpacity=".28" strokeWidth="2.2" fill="none" strokeLinecap="round" /></>
  const plate = (inner: React.ReactNode) => <><circle cx="50" cy="50" r="44" fill="#f3eaea" /><circle cx="50" cy="50" r="33" fill="#fffafa" stroke="#e0d2d6" />{inner}</>
  const f = rng(seed)
  const body: Record<string, () => React.ReactNode> = {
    curry: () => bowl(<>
      {Array.from({ length: 7 }, (_, i) => { const a = i * 0.9 + f(), d = 8 + f() * 15, x = 50 + Math.cos(a) * d, y = 50 + Math.sin(a) * d; return <rect key={i} x={x - 5} y={y - 4.5} width="10" height="9" rx="2.6" fill={h(q + 22, 85, 80)} stroke={h(q, 80, 46)} strokeWidth="1" transform={`rotate(${f() * 90} ${x} ${y})`} /> })}
      <path d="M33 52c5-12 22-15 29-5s-4 19-13 16-7-12 1-12" fill="none" stroke="#fff5e8" strokeWidth="2.3" strokeLinecap="round" opacity=".9" /><Garnish n={9} r={22} seed={seed} colors={leaf} /></>),
    soup: () => bowl(<><path d="M34 46c8-9 25-8 30 2s-10 17-18 13-5-11 3-11" fill="none" stroke="#fff1e2" strokeWidth="2.5" strokeLinecap="round" /><Garnish n={14} r={25} seed={seed} colors={['#4fae5c', '#ffd9a0', '#2f8a46']} /></>),
    rice: () => plate(<><circle cx="50" cy="50" r="27" fill={g} />{Array.from({ length: 90 }, (_, i) => { const a = f() * 6.3, d = Math.sqrt(f()) * 25, x = 50 + Math.cos(a) * d, y = 50 + Math.sin(a) * d; return <ellipse key={i} cx={x} cy={y} rx="3" ry="1" fill={i % 4 ? h(q + 8, 80, 84) : h(q - 6, 92, 58)} transform={`rotate(${f() * 180} ${x} ${y})`} /> })}
      {[0, 1, 2].map(i => <path key={i} d={`M${42 + i * 9} ${44 + (i % 2) * 11}q6-7 12 0-2 9-9 8-5-4-3-8z`} fill={h(22, 62, 42)} stroke={h(20, 60, 28)} />)}<Garnish n={10} r={20} seed={seed} colors={leaf} /></>),
    bread: () => plate(<>{[0, 1].map(i => <g key={i} transform={`rotate(${i * 55 - 30} 50 50) translate(${i * 4 - 2} ${i * 4 - 2})`}><path d="M50 22c14 0 20 12 18 28S60 78 50 78 34 66 32 50s4-28 18-28z" fill={g} stroke={h(q - 8, 55, 45)} strokeWidth="1.2" />{Array.from({ length: 12 }, (_, k) => <ellipse key={k} cx={38 + f() * 24} cy={30 + f() * 40} rx={1.5 + f() * 3} ry={1 + f() * 2} fill={h(q - 14, 60, 34)} opacity=".65" />)}</g>)}<Garnish n={12} r={19} seed={seed} colors={leaf} /></>),
    skewer: () => plate(<>{[0, 1, 2].map(i => <g key={i} transform={`rotate(-28 50 50) translate(0 ${i * 14 - 14})`}><path d="M14 50h74" stroke="#b98b5d" strokeWidth="1.8" strokeLinecap="round" />{[0, 1, 2, 3, 4].map(k => <rect key={k} x={24 + k * 10.5} y="44.5" width="9.5" height="11" rx="3" fill={k % 2 ? ['#5fae4a', '#e0433b', '#c9549b'][i] : g} stroke="#0003" />)}</g>)}<circle cx="72" cy="75" r="8" fill="#e9dede" /><circle cx="72" cy="75" r="6" fill="#5c9f47" /><Garnish n={7} r={26} seed={seed} colors={leaf} /></>),
    salad: () => bowl(<>{Array.from({ length: 16 }, (_, i) => { const a = f() * 6.3, d = Math.sqrt(f()) * 24, x = 50 + Math.cos(a) * d, y = 50 + Math.sin(a) * d; return <path key={i} d={`M${x - 8} ${y}q8-9 16 0-8 8-16 0z`} fill={['#79c36a', '#4fa653', '#efd9a6', '#f4e7cf'][i % 4]} transform={`rotate(${f() * 360} ${x} ${y})`} /> })}<Garnish n={26} r={26} seed={seed} colors={[h(q, 80, 50), h(q, 75, 38), h(q, 85, 62)]} /></>),
    drink: () => <><circle cx="50" cy="50" r="40" fill="#f3eaea" /><circle cx="50" cy="50" r="31" fill="#fff" fillOpacity=".6" stroke="#d7c7ce" strokeWidth="2" /><circle cx="50" cy="50" r="27" fill={g} />{[[41, 43], [58, 53], [46, 61]].map(([x, y], i) => <rect key={i} x={x - 6} y={y - 6} width="12" height="12" rx="3" fill="#fff" opacity=".42" transform={`rotate(${i * 35} ${x} ${y})`} />)}<path d="M53 48L82 16" stroke={h(q + 160, 45, 45)} strokeWidth="4" strokeLinecap="round" /><path d="M32 36q8-12 18-2-9 9-18 2z" fill="#57ad5a" /></>,
    cup: () => <><circle cx="50" cy="50" r="42" fill="#f3eaea" /><rect x="76" y="44" width="18" height="12" rx="6" fill="none" stroke="#d9c5cc" strokeWidth="4" /><circle cx="50" cy="50" r="28" fill="#fff" stroke="#d9c5cc" strokeWidth="2" /><circle cx="50" cy="50" r="23.5" fill={g} /><circle cx="44" cy="43" r="3" fill="#fff" opacity=".4" /><circle cx="50" cy="40" r="1.7" fill="#fff" opacity=".5" /><path d="M50 52l2 4 4.5.4-3.4 3 1 4.4-4-2.3-4 2.3 1-4.4-3.5-3 4.5-.4z" fill={h(q - 10, 60, 22)} /></>,
    dessert: () => plate(<><circle cx="50" cy="50" r="26" fill={h(q + 14, 70, 72)} opacity=".55" />{[[41, 46], [60, 55]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y + 1.5} r="13" fill="#0002" /><circle cx={x} cy={y} r="12.5" fill={g} /><path d={`M${x - 7} ${y - 4}a8 8 0 0 1 7-4.5`} stroke="#fff" strokeOpacity=".6" strokeWidth="2" fill="none" strokeLinecap="round" /></g>)}<Garnish n={16} r={17} seed={seed} colors={['#8cc063', '#d9648a', '#5f9c45']} /></>),
  }
  return (
    <svg viewBox="0 0 100 100" width={size ?? '100%'} height={size ?? '100%'} aria-hidden="true">
      <defs>
        <radialGradient id={u + 'f'} cx=".4" cy=".32" r=".8"><stop offset="0" stopColor={h(q + 8, 92, 64)} /><stop offset=".6" stopColor={h(q, 84, 50)} /><stop offset="1" stopColor={h(q - 8, 80, 32)} /></radialGradient>
        <linearGradient id={u + 'p'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8a6a80" /><stop offset=".5" stopColor="#3a2938" /><stop offset="1" stopColor="#1b1119" /></linearGradient>
      </defs>
      {(body[art.kind] ?? body.curry)()}
    </svg>
  )
}
export const DishPic = ({ dish }: { dish: Pick<Dish, 'photo' | 'art' | 'name'> }) => dish.photo ? <img src={dish.photo} alt="" loading="lazy" className="dish-photo" /> : <DishArt art={dish.art} />
