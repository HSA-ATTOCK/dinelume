import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export interface Table { usdz(): Promise<Blob>; dispose(): void }
/** Shows one 3D dish that can be turned with a finger. It only draws while something moves. */
export async function openTable(canvas: HTMLCanvasElement, file: string): Promise<Table> {
  const dish = (await new GLTFLoader().loadAsync(file)).scene
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }), scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.01, 10), still = matchMedia('(prefers-reduced-motion: reduce)').matches
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap
  { // Soft lamps for the shine on copper, glass and sauce.
    const s = new T.Scene(), lamp = (x: number, y: number, z: number, w: number, h: number, c: string, k: number) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m) }
    s.background = new T.Color('#57483f'); lamp(-5, 4, 4, 4, 5, '#ffe9cf', 8); lamp(6, 3, 1, 2, 6, '#ffe0bd', 6); lamp(0, 7, -1, 7, 4, '#ffffff', 6); lamp(-6, 1, -4, 2, 6, '#d5deff', 4)
    const p = new T.PMREMGenerator(gl); scene.environment = p.fromScene(s, 0.03).texture; scene.environmentIntensity = 0.85; p.dispose()
  }
  const box = new T.Box3().setFromObject(dish), size = box.getSize(new T.Vector3()), r = Math.hypot(size.x, size.y, size.z) / 2, mid = size.y / 2
  dish.traverse(o => { if (o instanceof T.Mesh) { o.castShadow = o.name !== 'glass'; o.receiveShadow = true } })
  const key = new T.DirectionalLight('#fff1de', 2.2); key.position.set(-r * 1.6, r * 4, r * 2.2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -r * 1.5, right: r * 1.5, top: r * 1.5, bottom: -r * 1.5, near: r, far: r * 9 }); key.shadow.normalBias = r * 0.01; key.shadow.radius = 5
  const floor = new T.Mesh(new T.CircleGeometry(r * 3, 48), new T.ShadowMaterial({ opacity: 0.28 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
  scene.add(dish, key, floor)
  const turn = new OrbitControls(cam, canvas); Object.assign(turn, { enablePan: false, enableZoom: false, enableDamping: true, autoRotate: !still, autoRotateSpeed: 1.4, minPolarAngle: 0.25, maxPolarAngle: 1.5 }); turn.target.set(0, mid, 0)
  turn.addEventListener('start', () => { turn.autoRotate = false })
  let raf = 0, dead = false, last = 0
  const draw = (t: number) => { raf = requestAnimationFrame(draw); const moved = turn.update(Math.min(0.05, (t - last) / 1000)); last = t; if (moved || fresh) { fresh = false; gl.render(scene, cam) } }
  let fresh = true
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return
    gl.setSize(w, h, false); cam.aspect = w / h; const d = r * (size.y > size.x ? 1.04 : 0.86) / Math.sin(Math.atan(Math.tan(Math.PI / 12) * Math.min(1, cam.aspect)))
    const way = cam.position.lengthSq() ? cam.position.clone().sub(turn.target).normalize() : new T.Vector3(0.25, 0.62, 1).normalize(); cam.position.copy(turn.target).addScaledVector(way, d); cam.updateProjectionMatrix(); fresh = true
  }
  const ro = new ResizeObserver(fit); ro.observe(canvas); fit(); raf = requestAnimationFrame(draw)
  return {
    async usdz() { const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js'), x = await new USDZExporter().parseAsync(dish, { quickLookCompatible: true }); return new Blob([x as BlobPart], { type: 'model/vnd.usdz+zip' }) },
    dispose() { if (dead) return; dead = true; cancelAnimationFrame(raf); ro.disconnect(); turn.dispose(); dish.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as T.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose() } } }); scene.environment?.dispose(); gl.dispose(); gl.forceContextLoss() },
  }
}
