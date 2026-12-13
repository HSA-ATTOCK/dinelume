import { Component, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, RoundedBox } from '@react-three/drei'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { chairs, type FloorPlan, type FloorTable } from '../../shared/floor.ts'
import { TONE_COLOR, TONE_LABEL, type Tone } from '../../shared/types.ts'
import { beamTexture, floorTexture, glowTexture, labelTexture } from './textures.ts'
import { SeatView, Sky, useSky } from './sky.tsx'
import { D, Prop, still, Walker, Walls } from './room.tsx'
import { Plan2D } from './Plan2D.tsx'

export interface TableLook { tone: Tone; sub?: string; seated?: number; people?: string[]; dim?: boolean }
export interface HallProps {
  plan: FloorPlan; looks?: Record<string, TableLook>; selected?: string | null; onSelect?: (id: string) => void
  walkTo?: string[]; brand?: string; spin?: boolean; top?: boolean; locked?: boolean; label?: string;
  /** Hour of the day, 0 to 24, for daylight. Without it the room keeps its evening look. */
  hour?: number
  /** Table to look out from, at eye height. */
  seat?: string | null; className?: string
}

const chairGeo = (() => {
  const m = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
  return mergeGeometries([m(0.42, 0.06, 0.4, 0, 0.45, 0), m(0.42, 0.45, 0.05, 0, 0.72, 0.19), ...[[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.17], [0.17, 0.17]].map(([x, z]) => m(0.04, 0.44, 0.04, x, 0.22, z))])!
})()
const personGeo = mergeGeometries([new THREE.CapsuleGeometry(0.15, 0.3, 6, 14).translate(0, 0.78, 0), new THREE.SphereGeometry(0.13, 18, 14).translate(0, 1.2, 0)])!
const FOLK = ['#ff7d55', '#6f88ff', '#2fc08d', '#cf74de', '#e6a62c', '#35b3d6']

function Seats({ plan, looks }: Pick<HallProps, 'plan' | 'looks'>) {
  const seats = useMemo(() => plan.tables.flatMap(t => chairs(t).map((c, i) => {
    const a = -t.rot * D
    return { t, i, x: t.x - plan.width / 2 + c.x * Math.cos(a) + c.y * Math.sin(a), z: t.y - plan.depth / 2 - c.x * Math.sin(a) + c.y * Math.cos(a), r: a - c.rot * D }
  })), [plan])
  const chairRef = useRef<THREE.InstancedMesh>(null), folkRef = useRef<THREE.InstancedMesh>(null)
  const real = useMemo(() => seats.filter(s => s.t.shape !== 'booth'), [seats])
  useEffect(() => {
    const o = new THREE.Object3D(), m = chairRef.current; if (!m) return
    real.forEach((s, i) => { o.position.set(s.x, 0, s.z); o.rotation.set(0, s.r, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix) })
    m.count = real.length; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere()
  }, [real])
  useEffect(() => {
    const o = new THREE.Object3D(), m = folkRef.current; if (!m) return
    let n = 0
    for (const s of seats) {
      const l = looks?.[s.t.id]; if (!l || s.i >= (l.seated ?? 0)) continue
      o.position.set(s.x, 0, s.z); o.rotation.set(0, s.r, 0); o.updateMatrix(); m.setMatrixAt(n, o.matrix)
      m.setColorAt(n++, new THREE.Color(l.people?.[s.i] ?? FOLK[(s.i + s.t.label.charCodeAt(0)) % FOLK.length]))
    }
    m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [seats, looks])
  return <>
    <instancedMesh key={'c' + real.length} ref={chairRef} args={[chairGeo, undefined, Math.max(1, real.length)]} castShadow receiveShadow><meshStandardMaterial color="#7a5560" roughness={0.7} /></instancedMesh>
    <instancedMesh key={'p' + seats.length} ref={folkRef} args={[personGeo, undefined, Math.max(1, seats.length)]} castShadow><meshStandardMaterial roughness={0.55} /></instancedMesh>
  </>
}

const Tag = memo(function Tag({ label, sub, color, strong, y }: { label: string; sub: string; color: string; strong: boolean; y: number }) {
  const [fonts, ready] = useState(false)
  useEffect(() => { let on = true; void Promise.all([document.fonts.load('700 60px "Unbounded Variable"'), document.fonts.load('600 34px "Onest Variable"')]).then(() => on && ready(true)); return () => { on = false } }, [])
  const map = useMemo(() => labelTexture(label, sub, color, strong), [label, sub, color, strong, fonts])
  useEffect(() => () => map.dispose(), [map])
  // Keep labels readable on phones: never smaller than about 54 pixels wide.
  const sprite = useRef<THREE.Sprite>(null), at = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    const o = sprite.current; if (!o) return
    const perPx = (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360) * camera.position.distanceTo(o.getWorldPosition(at))) / size.height
    const w = Math.min(2.7, Math.max(1.75, 54 * perPx)); o.scale.set(w, w * 0.457, 1)
  })
  return <sprite ref={sprite} position={[0, y, 0]} scale={[1.75, 0.8, 1]} renderOrder={10}><spriteMaterial map={map} depthTest={false} transparent toneMapped={false} /></sprite>
})

function frame(w: number, d: number) {
  const s = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2((x * w) / 2, (y * d) / 2)))
  s.holes.push(new THREE.Path([[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, y]) => new THREE.Vector2(x * (w / 2 - 0.045), y * (d / 2 - 0.045)))))
  return new THREE.ShapeGeometry(s)
}

function Table({ t, look, plan, selected, onSelect, quiet }: { quiet?: boolean; t: FloorTable; look?: TableLook; plan: FloorPlan; selected: boolean; onSelect?: (id: string) => void }) {
  const g = useRef<THREE.Group>(null), halo = useRef<THREE.Mesh>(null), cone = useRef<THREE.Mesh>(null), ring = useRef<THREE.Mesh>(null)
  const [hover, setHover] = useState(false), sky = useSky()
  const tone = look?.tone ?? 'free', color = TONE_COLOR[tone], lit = tone !== 'free' && !look?.dim, urgent = tone === 'help' || tone === 'bill'
  const round = t.shape === 'round', r = Math.max(t.w, t.d) / 2, calm = useMemo(still, []), target = useMemo(() => new THREE.Color(color), [color])
  const edge = useMemo(() => frame(t.w, t.d), [t.w, t.d])
  useFrame((s, dt) => {
    const k = calm ? 1 : 1 - Math.exp(-dt * 6), pulse = urgent && !calm ? 0.72 + 0.28 * Math.sin(s.clock.elapsedTime * 4.5) : 1
    const want = look?.dim ? 0 : lit ? 1 : selected ? 0.75 : hover ? 0.45 : 0.1
    for (const [ref, max] of [[halo, 0.95], [cone, 0.34], [ring, 1]] as const) {
      const m = ref.current?.material as THREE.MeshBasicMaterial | undefined; if (!m) continue
      m.opacity += (want * max * pulse * (ref === ring ? (quiet ? 0 : 1) : sky.current.lamp) - m.opacity) * k; m.color.lerp(target, k)
    }
    if (flame.current && !calm) flame.current.scale.y = 1 + 0.16 * Math.sin(s.clock.elapsedTime * 9 + t.x * 5) * Math.sin(s.clock.elapsedTime * 5.3)
    if (g.current) g.current.position.y += ((selected && !quiet ? 0.12 : 0) - g.current.position.y) * k
  })
  const pick = onSelect && {
    onClick: (e: ThreeEvent<MouseEvent>) => { if (e.delta > 8) return; e.stopPropagation(); onSelect(t.id) },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' },
    onPointerOut: () => { setHover(false); document.body.style.cursor = '' },
  }
  const wood = <meshStandardMaterial color={look?.dim ? '#4b3a42' : '#b0724f'} roughness={0.42} metalness={0.08} />
  const steel = <meshStandardMaterial color="#2a1c24" metalness={0.6} roughness={0.4} />
  const glow = { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } as const
  const plates = quiet ? chairs(t) : look?.seated && (tone === 'eating' || urgent) ? chairs(t).slice(0, look.seated) : [], flame = useRef<THREE.Group>(null)
  return (
    <group position={[t.x - plan.width / 2, 0, t.y - plan.depth / 2]} {...pick}>
      <mesh ref={halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} renderOrder={1}><planeGeometry args={[r * 2 + 2.5, r * 2 + 2.5]} /><meshBasicMaterial map={glowTexture()} {...glow} /></mesh>
      <group ref={g} rotation={[0, -t.rot * D, 0]}>
        {round ? <>
          <mesh position={[0, 0.74, 0]} scale={[t.w / 2, 1, t.d / 2]} castShadow receiveShadow><cylinderGeometry args={[1, 0.97, 0.06, 40]} />{wood}</mesh>
          <mesh ref={ring} position={[0, 0.775, 0]} scale={[t.w / 2, t.d / 2, 1]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.93, 1.03, 56]} /><meshBasicMaterial transparent opacity={0} toneMapped={false} /></mesh>
          <mesh position={[0, 0.37, 0]} castShadow><cylinderGeometry args={[0.05, 0.07, 0.72, 12]} />{steel}</mesh>
          <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.28, 0.3, 0.04, 24]} />{steel}</mesh>
        </> : <>
          <RoundedBox args={[t.w, 0.06, t.d]} radius={0.028} position={[0, 0.74, 0]} castShadow receiveShadow>{wood}</RoundedBox>
          <mesh ref={ring} position={[0, 0.774, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={edge}><meshBasicMaterial transparent opacity={0} toneMapped={false} /></mesh>
          {[-1, 1].map(s => <mesh key={s} position={[s * (t.w / 2 - 0.16), 0.36, 0]} castShadow><boxGeometry args={[0.07, 0.72, t.d * 0.7]} />{steel}</mesh>)}
        </>}
        {t.shape === 'booth' && [-1, 1].map(s => <group key={s} position={[0, 0, s * (t.d / 2 + 0.3)]}>
          <RoundedBox args={[t.w + 0.2, 0.44, 0.5]} radius={0.08} position={[0, 0.22, 0]} castShadow receiveShadow><meshStandardMaterial color="#7d2f45" roughness={0.8} /></RoundedBox>
          <RoundedBox args={[t.w + 0.2, 0.7, 0.14]} radius={0.06} position={[0, 0.72, s * 0.22]} castShadow><meshStandardMaterial color="#8f3a51" roughness={0.8} /></RoundedBox>
        </group>)}
        {quiet && <group position={[0, 0.78, 0]}>
          <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.045, 0.04, 0.1, 16]} /><meshStandardMaterial color="#ffd9a8" emissive="#c8641e" transparent opacity={0.85} /></mesh>
          <group ref={flame} position={[0, 0.1, 0]}><mesh position={[0, 0.035, 0]} scale={[1, 2.4, 1]}><sphereGeometry args={[0.014, 10, 8]} /><meshBasicMaterial color="#fff0b8" toneMapped={false} /></mesh></group>
          <sprite position={[0, 0.14, 0]} scale={[0.7, 0.7, 1]}><spriteMaterial map={glowTexture()} color="#ffa04a" opacity={0.55} transparent depthWrite={false} blending={THREE.AdditiveBlending} /></sprite>
        </group>}
        {plates.map((c, i) => <mesh key={i} position={[c.x * 0.6, 0.785, c.y * (round ? 0.6 : 0.5)]}><cylinderGeometry args={[0.12, 0.09, 0.02, 20]} /><meshStandardMaterial color="#fff6f0" roughness={0.3} /></mesh>)}
      </group>
      <mesh position={[0, 2.35, 0]}><coneGeometry args={[0.2, 0.2, 20, 1, true]} /><meshStandardMaterial color="#241720" side={THREE.DoubleSide} metalness={0.5} roughness={0.4} /></mesh>
      <mesh position={[0, 2.27, 0]}><sphereGeometry args={[0.065, 12, 10]} /><meshBasicMaterial color={lit ? color : '#6b5862'} toneMapped={false} /></mesh>
      <mesh ref={cone} position={[0, 1.52, 0]} renderOrder={3} raycast={() => null}><cylinderGeometry args={[0.14, r * 0.95, 1.5, 32, 1, true]} /><meshBasicMaterial map={beamTexture()} side={THREE.DoubleSide} {...glow} /></mesh>
      {!quiet && <Tag label={t.label} sub={look?.sub ?? ''} color={look?.dim ? '#6b5862' : selected ? '#ffffff' : color} strong={selected || (tone === 'help' && !look?.dim)} y={1.62} />}
    </group>
  )
}

function Camera({ plan, top, spin, locked }: Pick<HallProps, 'plan' | 'top' | 'spin' | 'locked'>) {
  const { camera, size } = useThree(), ctl = useRef<any>(null), goal = useRef<THREE.Vector3 | null>(null), placed = useRef(false)
  const W = plan.width, H = plan.depth
  useEffect(() => {
    const aspect = size.width / size.height, tall = aspect < 0.8
    const dir = top ? new THREE.Vector3(0, 1, 0.001) : new THREE.Vector3(tall ? 0 : 0.28, tall ? 1.15 : 0.92, 1).normalize()
    // Step back until every corner of the room is inside the view.
    const probe = (camera as THREE.PerspectiveCamera).clone(); probe.aspect = aspect; probe.updateProjectionMatrix()
    let d = 4
    for (; d < 90; d += 0.4) {
      probe.position.copy(dir).multiplyScalar(d); probe.lookAt(0, 0.3, 0); probe.updateMatrixWorld()
      const fits = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([x, z]) => {
        const p = new THREE.Vector3((x * W) / 2, top || z > 0 ? 0 : 1.9, (z * H) / 2).project(probe)
        return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.93
      })
      if (fits) break
    }
    goal.current = dir.multiplyScalar(d)
    if (placed.current) return
    placed.current = true
    camera.position.copy(goal.current).multiplyScalar(still() ? 1 : 1.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), still() ? 0 : -0.35)
  }, [camera, size.width, size.height, W, H, top])
  useFrame((_, dt) => {
    const c = ctl.current
    if (!goal.current || !c) return
    camera.position.lerp(goal.current, still() ? 1 : 1 - Math.exp(-dt * 3.2)); c.target.lerp(new THREE.Vector3(0, 0.3, 0), 0.2)
    if (camera.position.distanceTo(goal.current) < 0.05) goal.current = null
    c.update()
  })
  return <OrbitControls ref={ctl} enablePan={!locked} enableZoom={!locked} enableRotate={!locked} autoRotate={spin && !still()} autoRotateSpeed={0.5} enableDamping minDistance={4} maxDistance={Math.max(W, H) * 3.5} maxPolarAngle={1.25} onStart={() => { goal.current = null }} makeDefault />
}

const WARM: TableLook = { tone: 'cooking' }
function Scene(p: HallProps) {
  const { plan } = p, S = Math.max(plan.width, plan.depth), seat = plan.tables.some(t => t.id === p.seat) ? p.seat! : null
  const tex = useMemo(() => floorTexture(plan.finish, plan.width, plan.depth), [plan.finish, plan.width, plan.depth])
  useEffect(() => () => tex.dispose(), [tex])
  return <Sky hour={p.hour} size={S}>
    <mesh key={tex.uuid} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[plan.width, plan.depth]} /><meshStandardMaterial map={tex} roughness={plan.finish === 'marble' ? 0.25 : 0.62} metalness={0.05} /></mesh>
    <mesh position={[0, -0.1, 0]}><boxGeometry args={[plan.width + 0.24, 0.18, plan.depth + 0.24]} /><meshStandardMaterial color="#2b1822" /></mesh>
    <Walls plan={plan} top={p.top} />
    {plan.props.map(x => <Prop key={x.id} p={x} plan={plan} />)}
    <Seats plan={plan} looks={seat ? undefined : p.looks} />
    {plan.tables.map(t => <Table key={t.id} t={t} plan={plan} look={seat ? WARM : p.looks?.[t.id]} selected={p.selected === t.id} onSelect={seat ? undefined : p.onSelect} quiet={!!seat} />)}
    {p.walkTo?.filter(id => plan.tables.some(t => t.id === id)).map(id => <Walker key={id} plan={plan} to={id} color={p.brand ?? '#ff5a2b'} />)}
    {seat ? <SeatView plan={plan} id={seat} /> : <Camera plan={plan} top={p.top} spin={p.spin} locked={p.locked} />}
  </Sky>
}

class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? this.props.fallback : this.props.children }
}
let gl: boolean | null = null
function hasWebgl() {
  if (gl === null) try { gl = !!document.createElement('canvas').getContext('webgl2') } catch { gl = false }
  return gl
}

export default function Hall3D(p: HallProps) {
  const box = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(true)
  useEffect(() => { const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); o.observe(box.current!); return () => { o.disconnect(); document.body.style.cursor = '' } }, [])
  const flat = <Plan2D plan={p.plan} looks={p.looks} selected={p.selected} onSelect={p.onSelect} />
  return (
    <div ref={box} className={`hall ${p.className ?? ''}`} role="group" aria-label={p.label ?? 'Map of the hall'}>
      <Guard fallback={flat}>{hasWebgl() ? <Canvas aria-hidden shadows="percentage" dpr={[1, 1.75]} camera={{ fov: 32, near: 0.5, far: 250 }} frameloop={seen ? 'always' : 'never'} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} style={{ touchAction: p.locked && !p.seat ? 'pan-y' : 'none' }}><Scene {...p} /></Canvas> : flat}</Guard>
      {p.onSelect && <ul className="hall-list">{p.plan.tables.map(t => <li key={t.id}><button type="button" aria-pressed={p.selected === t.id} onClick={() => p.onSelect!(t.id)}>Table {t.label}, {t.seats} seats, {p.looks?.[t.id]?.sub || TONE_LABEL[p.looks?.[t.id]?.tone ?? 'free']}</button></li>)}</ul>}
    </div>
  )
}
