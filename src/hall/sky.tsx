import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { chairs, type FloorPlan } from '../../shared/floor.ts'
import { beamTexture } from './textures.ts'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const C = (s: string) => new THREE.Color(s)
interface Light { sky: THREE.Color; ground: THREE.Color; amb: number; sun: THREE.Color; sunI: number; cool: number; pane: THREE.Color; beam: number; lamp: number }
const look = (sky: string, ground: string, amb: number, sun: string, sunI: number, cool: number, pane: string, beam: number, lamp: number): Light => ({ sky: C(sky), ground: C(ground), amb, sun: C(sun), sunI, cool, pane: C(pane), beam, lamp })
const EVENING = look('#ffdcc8', '#5a3450', 1.9, '#ffe2c4', 2.6, 0.7, '#5a6bd8', 0, 1)
const NIGHT = look('#d8b4c4', '#3c2444', 1.25, '#ffcf9e', 1.7, 0.9, '#26306e', 0, 1.15)
const GOLD = look('#ffd2a8', '#6e3c4a', 2, '#ffac62', 3.5, 0.4, '#ff9f5c', 0.75, 0.8)
const DAY = look('#fff6ea', '#8d7068', 2.7, '#fff3dc', 3.7, 0.5, '#a9d8ff', 0.6, 0.45)
const HOURS: [number, Light][] = [[0, NIGHT], [5.5, NIGHT], [7, GOLD], [9, DAY], [16, DAY], [18.2, GOLD], [20, NIGHT], [24, NIGHT]]

const copy = (l: Light): Light => ({ ...l, sky: l.sky.clone(), ground: l.ground.clone(), sun: l.sun.clone(), pane: l.pane.clone() })
function blend(a: Light, b: Light, k: number, out: Light) {
  out.sky.lerpColors(a.sky, b.sky, k); out.ground.lerpColors(a.ground, b.ground, k); out.sun.lerpColors(a.sun, b.sun, k); out.pane.lerpColors(a.pane, b.pane, k)
  for (const n of ['amb', 'sunI', 'cool', 'beam', 'lamp'] as const) out[n] = a[n] + (b[n] - a[n]) * k
  return out
}
function lightAt(hour: number | undefined): Light {
  if (hour === undefined) return EVENING
  const i = Math.max(1, HOURS.findIndex(([h]) => h >= hour)), [h0, a] = HOURS[i - 1], [h1, b] = HOURS[i]
  return blend(a, b, (hour - h0) / (h1 - h0), copy(a))
}

const SkyCtx = createContext<RefObject<Light>>({ current: EVENING })
export const useSky = () => useContext(SkyCtx)

/** Lights the room for an hour of the day and glides between hours. */
export function Sky({ hour, size: S, children }: { hour?: number; size: number; children: ReactNode }) {
  const want = useMemo(() => lightAt(hour), [hour]), now = useRef<Light>(null!); now.current ??= copy(want)
  const amb = useRef<THREE.HemisphereLight>(null), sun = useRef<THREE.DirectionalLight>(null), cool = useRef<THREE.DirectionalLight>(null), at = useRef(hour ?? 14)
  useFrame((_, dt) => {
    const l = now.current, k = still() ? 1 : 1 - Math.exp(-dt * 4); blend(l, want, k, l)
    amb.current?.color.copy(l.sky); amb.current?.groundColor.copy(l.ground); if (amb.current) amb.current.intensity = l.amb
    if (cool.current) cool.current.intensity = l.cool
    if (!sun.current) return
    sun.current.color.copy(l.sun); sun.current.intensity = l.sunI
    if (hour === undefined) return
    // The sun crosses the room from left to right, so shadows move with the hour.
    at.current += (hour - at.current) * k
    const a = THREE.MathUtils.clamp((at.current - 13) / 7, -1, 1)
    sun.current.position.set(a * S * 0.75, S * (0.95 - 0.35 * Math.abs(a)), S * 0.3)
  })
  return <SkyCtx value={now}>
    <hemisphereLight ref={amb} args={['#ffdcc8', '#5a3450', 1.9]} />
    <directionalLight ref={sun} position={[S * 0.35, S * 0.9, S * 0.3]} intensity={2.6} color="#ffe2c4" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-S * 0.75} shadow-camera-right={S * 0.75} shadow-camera-top={S * 0.75} shadow-camera-bottom={-S * 0.75} shadow-camera-far={S * 3} shadow-bias={-0.0006} shadow-normalBias={0.03} />
    <directionalLight ref={cool} position={[-S, S * 0.4, -S * 0.2]} intensity={0.7} color="#7c8cff" />
    {children}
  </SkyCtx>
}

/** A window pane that shows the sky, with daylight falling onto the floor in front of it. */
export function Pane({ len, z, flip }: { len: number; z: number; flip: number }) {
  const sky = useSky(), pane = useRef<THREE.MeshBasicMaterial>(null), beam = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(() => {
    pane.current?.color.copy(sky.current.pane)
    if (beam.current) { beam.current.color.copy(sky.current.sun); beam.current.opacity = sky.current.beam }
  })
  return <>
    <mesh position={[0, 0, z]}><planeGeometry args={[len, 1.25]} /><meshBasicMaterial ref={pane} color="#5a6bd8" side={THREE.DoubleSide} toneMapped={false} /></mesh>
    <mesh position={[0, -1.425, 1.35 * flip]} rotation={[-Math.PI / 2, 0, flip > 0 ? 0 : Math.PI]} renderOrder={1} raycast={() => null}><planeGeometry args={[len * 1.15, 2.3]} /><meshBasicMaterial ref={beam} map={beamTexture()} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} side={THREE.DoubleSide} /></mesh>
  </>
}

/** Puts the camera on a chair. Drag to look around. */
export function SeatView({ plan, id }: { plan: FloorPlan; id: string }) {
  const { camera, gl } = useThree(), aim = useRef({ yaw: 0, pitch: -0.1, t: 0, moved: false })
  const from = useRef<{ p: THREE.Vector3; q: THREE.Quaternion } | null>(null)
  const seat = useMemo(() => {
    const t = plan.tables.find(t => t.id === id)!, a = (-t.rot * Math.PI) / 180, W = plan.width / 2, H = plan.depth / 2
    const all = chairs(t).map(c => new THREE.Vector3(t.x - W + c.x * Math.cos(a) + c.y * Math.sin(a), 1.24, t.y - H - c.x * Math.sin(a) + c.y * Math.cos(a)))
    const table = new THREE.Vector3(t.x - W, 1.24, t.y - H)
    // Take the chair that looks across the table into the most room.
    const depth = (p: THREE.Vector3) => { const d = table.clone().sub(p).normalize(); return Math.min(d.x ? (Math.sign(d.x) * W - p.x) / d.x : 99, d.z ? (Math.sign(d.z) * H - p.z) / d.z : 99) }
    const p = all.sort((x, y) => depth(y) - depth(x))[0] ?? table.clone().add(new THREE.Vector3(0, 0, 0.8)), d = table.clone().sub(p)
    // Lean a little towards the middle of the room.
    const mid = new THREE.Vector3(-p.x, 0, -p.z).normalize(); d.normalize().addScaledVector(mid, 0.5)
    p.x = THREE.MathUtils.clamp(p.x, -W + 0.3, W - 0.3); p.z = THREE.MathUtils.clamp(p.z, -H + 0.3, H - 0.3)
    return { p, yaw: Math.atan2(-d.x, -d.z) }
  }, [plan, id])
  useEffect(() => {
    from.current = { p: camera.position.clone(), q: camera.quaternion.clone() }
    aim.current = { yaw: seat.yaw, pitch: -0.1, t: still() ? 1 : 0, moved: false }
    const el = gl.domElement; let last: [number, number] | null = null
    const down = (e: PointerEvent) => { last = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (!last) return
      const a = aim.current, k = 2.2 / el.clientWidth; a.moved = true
      a.yaw += (e.clientX - last[0]) * k; a.pitch = THREE.MathUtils.clamp(a.pitch + (e.clientY - last[1]) * k, -0.8, 0.5); last = [e.clientX, e.clientY]
    }
    const up = () => { last = null }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [camera, gl, seat])
  useEffect(() => { const c = camera as THREE.PerspectiveCamera, { fov, near } = c; return () => { c.fov = fov; c.near = near; c.updateProjectionMatrix() } }, [camera])
  const goal = useMemo(() => ({ q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ') }), [])
  useFrame(({ clock, size }, dt) => {
    const a = aim.current, c = camera as THREE.PerspectiveCamera, f = from.current; if (!f) return
    a.t = Math.min(1, a.t + Math.min(dt, 0.05) / 1.9)
    const e = a.t * a.t * (3 - 2 * a.t), sway = a.moved || still() ? 0 : Math.sin(clock.elapsedTime * 0.35) * 0.16 * e
    goal.q.setFromEuler(goal.e.set(a.pitch, a.yaw + sway, 0))
    c.position.lerpVectors(f.p, seat.p, e); c.quaternion.slerpQuaternions(f.q, goal.q, e)
    c.fov = 32 + ((size.width < size.height ? 78 : 62) - 32) * e; c.near = 0.5 - 0.42 * e; c.updateProjectionMatrix()
  })
  return <mesh position={[0, 2.5, 0]} rotation={[Math.PI / 2, 0, 0]}><planeGeometry args={[plan.width, plan.depth]} /><meshStandardMaterial color="#6b4a58" emissive="#2a1822" roughness={1} /></mesh>
}
