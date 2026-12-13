import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { FloorPlan, FloorProp } from '../../shared/floor.ts'
import { Pane } from './sky.tsx'
import { glowTexture } from './textures.ts'

export const D = Math.PI / 180
const WALL = 2.5, ON_WALL = ['window', 'door', 'art']
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const dark = <meshStandardMaterial color="#241720" metalness={0.8} roughness={0.3} />

function WallThing({ p, along, flip }: { p: FloorProp; along: number; flip: number }) {
  const len = Math.max(p.w, p.d), z = 0.07 * flip, trim = <meshStandardMaterial color="#e8cbb8" />
  if (p.kind === 'window') return <group position={[along, 1.45, 0]}>
    <Pane len={len} z={z} flip={flip} />
    {[-0.5, 0, 0.5].map(k => <mesh key={k} position={[k * len, 0, z]}><boxGeometry args={[0.05, 1.3, 0.05]} />{trim}</mesh>)}
    {[-0.62, 0.62].map(k => <mesh key={k} position={[0, k, z]}><boxGeometry args={[len + 0.1, 0.06, 0.08]} />{trim}</mesh>)}
  </group>
  if (p.kind === 'door') return <group position={[along, 1.05, z]}>
    <mesh><boxGeometry args={[len, 2.1, 0.07]} /><meshStandardMaterial color="#c98a5c" roughness={0.5} /></mesh>
    <mesh position={[0, 0.2, 0.04 * flip]}><boxGeometry args={[len * 0.72, 1.3, 0.03]} /><meshBasicMaterial color="#ffd9a3" toneMapped={false} /></mesh>
  </group>
  return <group position={[along, 1.55, z]}>
    <mesh><boxGeometry args={[len, 0.85, 0.05]} /><meshStandardMaterial color="#e6b77d" metalness={0.5} roughness={0.35} /></mesh>
    <mesh position={[0, 0, 0.03 * flip]}><boxGeometry args={[len - 0.14, 0.7, 0.02]} /><meshStandardMaterial color="#b5413a" emissive="#5a1a18" /></mesh>
  </group>
}

/** Walls between the camera and the room sink into the floor, like a doll's house, so tables are never hidden. */
export function Walls({ plan, top }: { plan: FloorPlan; top?: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]), { width: W, depth: H } = plan
  const sides = useMemo(() => [
    { n: [0, 1], pos: [0, -H / 2], len: W, rot: 0, pick: (p: FloorProp) => p.y < 0.45, along: (p: FloorProp) => p.x - W / 2, flip: 1 },
    { n: [0, -1], pos: [0, H / 2], len: W, rot: 0, pick: (p: FloorProp) => p.y > H - 0.45, along: (p: FloorProp) => p.x - W / 2, flip: -1 },
    { n: [1, 0], pos: [-W / 2, 0], len: H, rot: Math.PI / 2, pick: (p: FloorProp) => p.x < 0.45, along: (p: FloorProp) => H / 2 - p.y, flip: 1 },
    { n: [-1, 0], pos: [W / 2, 0], len: H, rot: Math.PI / 2, pick: (p: FloorProp) => p.x > W - 0.45, along: (p: FloorProp) => H / 2 - p.y, flip: -1 },
  ], [W, H])
  const things = plan.props.filter(p => ON_WALL.includes(p.kind)), used = new Set<string>()
  useFrame(({ camera }, dt) => sides.forEach((s, i) => {
    const g = refs.current[i]; if (!g) return
    const inside = (camera.position.x - s.pos[0]) * s.n[0] + (camera.position.z - s.pos[1]) * s.n[1] > 0.5
    g.scale.y += ((top || !inside ? 0.07 : 1) - g.scale.y) * (1 - Math.exp(-dt * 7))
  }))
  return <>{sides.map((s, i) => (
    <group key={i} ref={e => { refs.current[i] = e }} position={[s.pos[0], 0, s.pos[1]]} rotation={[0, s.rot, 0]}>
      <mesh position={[0, WALL / 2, 0]} receiveShadow><boxGeometry args={[s.len + 0.12, WALL, 0.12]} /><meshStandardMaterial color={plan.wall} roughness={0.9} /></mesh>
      <mesh position={[0, 0.45, 0.065 * s.flip]}><boxGeometry args={[s.len, 0.9, 0.02]} /><meshStandardMaterial color="#2b1822" roughness={0.6} /></mesh>
      {things.filter(p => !used.has(p.id) && s.pick(p) && used.add(p.id)).map(p => <WallThing key={p.id} p={p} along={s.along(p)} flip={s.flip} />)}
    </group>
  ))}</>
}

const steps = (n: number, f: (i: number, n: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => f(i, n))
export function Prop({ p, plan }: { p: FloorProp; plan: FloorPlan }) {
  const edge = p.x < 0.45 || p.y < 0.45 || p.x > plan.width - 0.45 || p.y > plan.depth - 0.45
  if (ON_WALL.includes(p.kind) && edge) return null
  const box = (h: number, color: string) => <mesh position={[0, h / 2, 0]} castShadow receiveShadow><boxGeometry args={[p.w, h, p.d]} /><meshStandardMaterial color={color} roughness={0.6} /></mesh>
  const make: Record<FloorProp['kind'], () => React.ReactNode> = {
    wall: () => box(1.5, plan.wall),
    window: () => <><mesh position={[0, 1, 0]}><boxGeometry args={[p.w, 1.6, 0.05]} /><meshStandardMaterial color="#8fa0ff" transparent opacity={0.3} /></mesh>{box(0.3, '#e8cbb8')}</>,
    door: () => box(2, '#c98a5c'),
    art: () => box(1.4, '#b5413a'),
    kitchen: () => <>
      {box(0.95, '#4c3a45')}
      <mesh position={[0, 0.97, 0]}><boxGeometry args={[p.w + 0.06, 0.05, p.d + 0.06]} /><meshStandardMaterial color="#d9c9c4" metalness={0.7} roughness={0.25} /></mesh>
      {steps(Math.max(1, Math.floor(p.w / 1.1)), (i, n) => <group key={i} position={[((i + 0.5) / n - 0.5) * p.w, 1, 0]}>
        <mesh position={[0, 0.09, 0]} castShadow><cylinderGeometry args={[0.2, 0.17, 0.18, 20]} />{dark}</mesh>
        <mesh position={[0, 0.185, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.175, 20]} /><meshBasicMaterial color={['#ff7a3a', '#ffb52e', '#e0533a'][i % 3]} toneMapped={false} /></mesh>
      </group>)}
      <mesh position={[0, 0.03, p.d / 2 + 0.4]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[p.w + 1, 1.8]} /><meshBasicMaterial map={glowTexture()} color="#ff7a3a" transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
    </>,
    bar: () => <>
      {box(1.05, '#5e2c3b')}
      <mesh position={[0, 1.08, 0]} castShadow><boxGeometry args={[p.w + 0.12, 0.06, p.d + 0.12]} /><meshStandardMaterial color="#e0a36f" roughness={0.3} /></mesh>
      <mesh position={[0, 0.06, 0]}><boxGeometry args={[p.w + 0.02, 0.04, p.d + 0.02]} /><meshBasicMaterial color="#ffb52e" toneMapped={false} /></mesh>
      {steps(Math.max(1, Math.floor(p.w / 0.32)), (i, n) => <mesh key={i} position={[((i + 0.5) / n - 0.5) * p.w, 1.25, -p.d * 0.22]}><cylinderGeometry args={[0.035, 0.05, 0.28 + (i % 3) * 0.05, 10]} /><meshStandardMaterial color={['#42dda0', '#ffb52e', '#7c8cff', '#ff6a3d'][i % 4]} emissive={['#1b7350', '#8a5a08', '#37408a', '#8a2f12'][i % 4]} roughness={0.2} /></mesh>)}
    </>,
    plant: () => <>
      <mesh position={[0, 0.2, 0]} castShadow><cylinderGeometry args={[p.w * 0.4, p.w * 0.3, 0.4, 16]} /><meshStandardMaterial color="#c9724e" /></mesh>
      {steps(9, i => { const a = i * 2.4; return <mesh key={i} position={[Math.cos(a) * p.w * 0.3, 0.7 + (i % 4) * 0.16, Math.sin(a) * p.w * 0.3]} rotation={[Math.sin(a) * 0.7, a, Math.cos(a) * -0.7]} scale={[0.1, 0.36, 0.03]} castShadow><sphereGeometry args={[1, 8, 8]} /><meshStandardMaterial color={i % 2 ? '#2f8a58' : '#48ad6c'} roughness={0.7} /></mesh> })}
    </>,
    pillar: () => <mesh position={[0, 0.75, 0]} castShadow><cylinderGeometry args={[p.w / 2, p.w / 2, 1.5, 24]} /><meshStandardMaterial color="#8c6470" roughness={0.8} /></mesh>,
    sofa: () => <>{box(0.42, '#7d2f45')}<mesh position={[0, 0.6, -p.d / 2 + 0.09]} castShadow><boxGeometry args={[p.w, 0.5, 0.18]} /><meshStandardMaterial color="#8f3a51" roughness={0.85} /></mesh></>,
    rug: () => <>{([[0, '#8a2f3f', 0.008], [0.3, '#5a1f35', 0.012]] as const).map(([inset, c, y]) => <mesh key={c} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[Math.max(0.1, p.w - inset), Math.max(0.1, p.d - inset)]} /><meshStandardMaterial color={c} roughness={1} /></mesh>)}</>,
    stairs: () => <>{steps(6, i => <mesh key={i} position={[0, (i + 1) * 0.1, ((i + 0.5) / 6 - 0.5) * -p.d]} castShadow><boxGeometry args={[p.w, (i + 1) * 0.2, p.d / 6]} /><meshStandardMaterial color="#9a7a78" /></mesh>)}</>,
    wc: () => <>{box(1.5, '#3c3a56')}<mesh position={[0, 0.65, p.d / 2 + 0.02]}><planeGeometry args={[0.65, 1.25]} /><meshBasicMaterial color="#9aa6ff" toneMapped={false} /></mesh></>,
  }
  return <group position={[p.x - plan.width / 2, 0, p.y - plan.depth / 2]} rotation={[0, -p.rot * D, 0]}>{make[p.kind]()}</group>
}

/** A bright dot walking from the kitchen to the table a waiter is heading to. */
export function Walker({ plan, to, color }: { plan: FloorPlan; to: string; color: string }) {
  const dot = useRef<THREE.Group>(null), start = useRef<number | null>(null)
  const { curve, geo } = useMemo(() => {
    const t = plan.tables.find(x => x.id === to)!, k = plan.props.find(p => p.kind === 'kitchen') ?? { x: plan.width / 2, y: 0.5, d: 0 }
    const v = (x: number, y: number) => new THREE.Vector3(x - plan.width / 2, 0.06, y - plan.depth / 2)
    const ay = k.y + k.d / 2 + 0.3, side = t.x + (k.x < t.x ? -1 : 1) * (t.w / 2 + 0.6)
    const curve = new THREE.CatmullRomCurve3([v(k.x, ay), v(k.x + (side - k.x) * 0.5, ay + 0.45), v(side, ay + 0.75), v(side, (ay + t.y) / 2 + 0.2), v(side, t.y)], false, 'catmullrom', 0.2)
    return { curve, geo: new THREE.TubeGeometry(curve, 60, 0.035, 8) }
  }, [plan, to])
  useEffect(() => () => geo.dispose(), [geo])
  useFrame(s => {
    start.current ??= s.clock.elapsedTime
    const p = still() ? 1 : Math.min(1, (s.clock.elapsedTime - start.current) / 5), e = p * p * (3 - 2 * p), at = curve.getPointAt(e)
    dot.current?.position.set(at.x, 0.3, at.z)
    geo.setDrawRange(0, Math.floor((geo.index!.count * e) / 6) * 6)
  })
  return <>
    <mesh geometry={geo}><meshBasicMaterial color={color} toneMapped={false} /></mesh>
    <group ref={dot}><mesh><sphereGeometry args={[0.17, 20, 16]} /><meshBasicMaterial color="#fff" toneMapped={false} /></mesh><sprite scale={[1.5, 1.5, 1]}><spriteMaterial map={glowTexture()} color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending} /></sprite></group>
  </>
}
