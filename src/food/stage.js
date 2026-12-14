// The stage: puts a dish together from its description, bursts it open, and changes dishes.
import * as T from 'three'
import { shapes, tint, lathe, latheRaw, rng } from './shapes.js'
import { looks, liquid, drops, glass, surface, tip } from './materials.js'
import { DISHES } from './dishes.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const LOOK = { rice: 'rice', chicken: 'meat', drumstick: 'meat', paneer: 'paneer', butter: 'butter', mango: 'mango', ice: 'ice', mint: 'leaf', basil: 'leaf', coriander: 'herb', onion: 'onion', crisp: 'crisp', chilli: 'shiny', greenchilli: 'shiny', pepper: 'shiny', greenpepper: 'shiny', lemon: 'lemon', wedge: 'wedge', tomato: 'tomato', pickle: 'pickle', anise: 'spice', cinnamon: 'spice', cardamom: 'nut', cashew: 'nut', garlic: 'nut', pistachio: 'nut', sesame: 'nut', saffron: 'shiny', petal: 'petal', pepperoni: 'pepperoni', olive: 'dark', mushroom: 'shroom', strawberry: 'strawberry', kebab: 'grill', skewer: 'steel', naan: 'bread', jamun: 'jamun', buntop: 'bun', bunbase: 'bun', patty: 'patty', cheese: 'cheese', lettuce: 'lettuce', slice: 'pizza', chip: 'chip' }
const geos = new Map(), mats = new Map()
const once = (m, k, f) => { if (!m.has(k)) m.set(k, f()); return m.get(k) }
const shape = k => once(geos, k, () => shapes[k === 'drop' ? 'blob' : k === 'greenpepper' ? 'pepper' : k]())
const { sin, cos, PI, sqrt, min, max } = Math
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(2, -9 * t) * (1 - t)
const inout = t => { t = min(1, max(0, t)); return t * t * (3 - 2 * t) }

export function vessel(kind, fill) {
  const g = new T.Group(), add = (geo, mat, c = '#fff') => { const m = new T.Mesh(tint(geo, c), mat); m.castShadow = m.receiveShadow = true; g.add(m); return m }
  const D = T.DoubleSide
  if (kind === 'handi') {
    const copper = surface({ a: '#e08a4e', b: '#c2683a', rough: .27, metal: 1, pat: 'hammer', bump: .11, glow: 0, side: D, env: 1.3 })
    add(lathe([[0, -1.9], [.9, -1.86], [1.5, -1.45], [1.72, -.9], [1.5, -.38], [1.34, -.2], [1.36, -.08], [1.56, .02], [1.6, .05], [1.55, .08], [1.36, .02], [1.28, -.1]], 96), copper)
    for (const s of [1, -1]) { const t = new T.TorusGeometry(.27, .05, 12, 32); t.rotateY(PI / 2); t.rotateZ(s * .35); t.translate(s * 1.72, -.5, 0); add(t, copper) }
  } else if (kind === 'karahi') {
    const steel = surface({ a: '#d9d3cc', b: '#b5aaa0', rough: .25, metal: 1, pat: 'hammer', bump: .05, glow: 0, side: D, env: 1.3 })
    add(lathe([[0, -1.05], [.8, -1], [1.35, -.68], [1.68, -.12], [1.78, .16], [1.84, .2], [1.8, .24], [1.72, .17], [1.6, -.1]], 96), steel)
    for (const s of [1, -1]) { const t = new T.TorusGeometry(.36, .055, 12, 48); t.rotateX(-.5); t.rotateY(s * .35); t.translate(s * 2.02, .22, 0); add(t, steel) }
  } else if (kind === 'bowl') {
    const clay = surface({ a: '#4a1f35', b: '#2c1222', rough: .2, bump: .02, side: D, glow: .05, env: 1.3 })
    add(lathe([[0, -1.1], [.62, -1.08], [.7, -1], [1.2, -.72], [1.6, -.15], [1.68, .22], [1.64, .27], [1.58, .2], [1.5, -.1]], 96), clay)
  } else if (kind === 'slate' || kind === 'board') {
    const b = kind === 'slate' ? surface({ a: '#34303a', b: '#1d1a21', rough: .62, bump: .05, scale: 1.5, glow: .03 }) : surface({ a: '#8a4f28', b: '#5c3018', rough: .5, bump: .03, scale: .9, glow: .05 })
    const geo = kind === 'slate' ? new RoundedBoxGeometry(4.5, .14, 2.9, 3, .05) : lathe([[0, -.1], [1.7, -.1], [1.82, -.06], [1.85, 0], [1.82, .07], [1.74, .1], [0, .1]], 96); geo.translate(0, kind === 'slate' ? -.07 : .02, 0); add(geo, b).castShadow = false
  } else if (kind === 'glass') {
    const m = add(latheRaw([[0, -1.62], [.5, -1.62], [.56, -1.56], [.66, -.4], [.8, 1.42], [.78, 1.45], [.755, 1.42], [.62, -.4], [.52, -1.42], [0, -1.44]], 72), glass()); m.castShadow = false; m.renderOrder = 3
    const l = add(latheRaw([[0, -1.4], [.51, -1.4], [.61, -.4], [.735, 1.2], [.73, 1.25], [.6, 1.27], [0, 1.27]], 64), liquid(fill.c, fill.b, { rough: .4, glow: .22, env: .4 })); l.castShadow = false
  }
  const R = { karahi: 1.64, bowl: 1.52 }[kind]
  if (fill && R) { const d = new T.RingGeometry(.001, 1, 72, 10); d.rotateX(-PI / 2); const m = add(d, liquid(fill.c, fill.b, { pat: fill.swirl ? 'swirl' : 'sauce', bump: .03 })); m.scale.set(R, 1, R); m.position.y = .03 }
  return { g, R: R ?? 1.1 }
}

const E = new T.Euler(), Q = () => new T.Quaternion()
const q3 = (x, y, z) => Q().setFromEuler(E.set(x, y, z))
export function build(id) {
  const d = DISHES[id], r = rng([...id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)), g = new T.Group(), inner = new T.Group(), sets = []
  g.add(inner); if (d.tilt) { inner.rotation.x = d.tilt; inner.position.y = .35; inner.scale.setScalar(.92) }
  const cy = d.centre ?? 1.3, v = vessel(d.vessel, d.fill); inner.add(v.g)
  let far = r(), mid = r()
  const rr = (a, b) => a + r() * (b - a), rq = () => q3(rr(0, 6.3), rr(0, 6.3), rr(0, 6.3)), flatQ = () => q3(rr(-.25, .25), rr(0, 6.3), rr(-.25, .25))
  const dome = k => { const a = rr(0, 2 * PI), u = sqrt(r()) * .97, h = .78 * Math.pow(1 - u * u, .75); return V(cos(a) * u * 1.27 * k, h * k + .02, sin(a) * u * 1.27 * k) }
  const start = (how, i) => {
    if (Array.isArray(how)) { const a = how[i % how.length]; return [V(a[0], a[1], a[2]), q3(a[3], a[4], a[5])] }
    if (how === 'heap' || how === 'bed') return [dome(rr(.93, 1.03)), rq()]
    if (how === 'peak') return [dome(1.06), flatQ()]
    if (how === 'top') { const a = rr(0, 6.3), u = sqrt(r()) * (d.vessel === 'slate' ? 1.25 : 1.2); return [V(cos(a) * u * (d.vessel === 'slate' ? 1.5 : 1), id.startsWith('naan') ? .72 - u * .25 : id === 'kebab' ? .06 : .1, sin(a) * u), flatQ()] }
    if (how === 'float') { const a = i * 2.4 + .4, u = sqrt((i + .6) / 10.5) * 1.2; return [V(cos(a) * u, .06, sin(a) * u), q3(rr(-.4, .4), rr(0, 6), rr(-.4, .4))] }
    if (how === 'rim') { const a = rr(0, 6.3), u = sqrt(r()) * .55; return [V(cos(a) * u, 1.32, sin(a) * u), flatQ()] }
    if (how === 'inglass') return [V(rr(-.2, .2), rr(.7, 1.1), rr(-.2, .2)), rq()]
    if (how === 'pizza') { const a = i * 2.399 + far * 6, u = sqrt(rr(.06, .9)) * 1.4; return [V(cos(a) * u, .13, sin(a) * u), flatQ()] }
    if (how === 'wedges') return [V(0, 0, 0), q3(0, i * PI / 4 + .2, 0)]
    if (how === 'bun') { const a = i * 2.399, u = sqrt((i + .5) / 46) * .85, y = sqrt(1 - u * u), n = V(cos(a) * u, y / .74, sin(a) * u).normalize(); return [V(cos(a) * u * 1.04, 1.16 + y * .775, sin(a) * u * 1.04), Q().setFromUnitVectors(V(0, 0, 1), n).multiply(q3(0, 0, rr(0, 6)))] }
    return [V(rr(-.5, .5), d.vessel === 'none' ? .05 : rr(-.2, .15) + (d.vessel === 'board' ? .7 : 0), rr(-.5, .5)), rq()]
  }
  const end = (how, i, p, q) => {
    if (Array.isArray(how)) { const a = how[i % how.length]; return [V(a[0], a[1], a[2]), q3(a[3], a[4], a[5])] }
    const arc = (k, lo, hi, z0, z1) => { const a = -.3 + k * (PI + .6), u = rr(lo, hi); return V(cos(a) * 2.08 * u, cy + sin(a) * 1.5 * u - .12, rr(z0, z1)) }
    if (how === 'stay') { const u = Math.hypot(p.x, p.z) / 1.3; return [V(p.x * .97, p.y * .42 + .03 + .1 * r() * (1 - u), p.z * .97), q] }
    if (how === 'far') { far = (far + .618034) % 1; return [arc(far, .88, 1.13, -.7, .9), rq()] }
    if (how === 'mid') { mid = (mid + .618034) % 1; return [arc(mid, .5, .95, -.8, 1.1), rq()] }
    if (how === 'near') { const a = i * 2.4 + 1, u = .25 + .5 * sqrt(i / 6); return [V(cos(a) * u * 1.4, cy + .15 + sin(a) * u * 1.1, rr(.2, .8)), rq()] }
    if (how === 'up') { const a = .25 + ((i * .618 + .2) % 1) * (PI - .5), u = .72 + .42 * ((i * .37) % 1); return [V(cos(a) * 1.75 * u, .75 + sin(a) * 1.75 * u, rr(-.5, .6)), rq()] }
    if (how === 'rise') return [V(p.x * 1.22, rr(.45, 1.75), p.z * 1.16), q3(rr(-.7, .7), rr(0, 6.3), rr(-.7, .7))]
    if (how === 'apart') { const a = i * PI / 4 + .2; return [V(cos(a) * .34, .05 + .14 * sin(i * 2.4), -sin(a) * .34), q3(0, i * PI / 4 + .2, 0).multiply(q3(0, 0, .1))] }
    if (how === 'buntop') { const m = new T.Matrix4().compose(V(.02, 2.08, 0), q3(.16, .4, -.09), V(1, 1, 1)); return [p.clone().sub(V(0, 1.16, 0)).applyMatrix4(m), q3(.16, .4, -.09).multiply(q)] }
    const a = rr(-.35, PI + .35), u = Math.pow(r(), .6) * 1.2; return [V(cos(a) * 2.05 * u, cy + sin(a) * 1.45 * u - .15, rr(-1, 1.2)), rq()]
  }
  const liq = d.splash && drops(d.splash.c, d.splash.b)
  for (const [kind, n, size, from, to, x = {}] of d.pieces) {
    const still = Array.isArray(to) || to === 'stay' || to === 'apart' || to === 'buntop'
    const mat = kind === 'drop' ? (x.liquid ? liq : drops(x.color)) : once(mats, LOOK[kind], looks[LOOK[kind]])
    const m = new T.InstancedMesh(shape(kind), mat, n); m.frustumCulled = false; m.castShadow = size > .1; m.receiveShadow = true
    if (kind === 'ice') m.renderOrder = 2
    const col = new T.Color(), list = []
    for (let i = 0; i < n; i++) {
      const [p, q] = start(from, i), [p2, qq] = end(to, i, p, q), hid = from === 'in' || from === 'inglass'
      const s = V(1, 1, 1).multiplyScalar(size * (still && to !== 'stay' ? 1 : kind === 'drop' ? .25 + .85 * Math.pow(r(), 2.4) : rr(.85, 1.18)))
      if (x.flat) q.multiply(q3(-PI / 2, 0, 0))
      if (kind === 'olive' && from === 'pizza') q.multiply(q3(PI / 2, 0, 0))
      if (kind === 'drop') s.y *= rr(1, 1.9)
      if (kind === 'rice') s.multiply(V(.85, 1, .85))
      list.push({ p, q, p2, q2: qq, s, hid, ax: V(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize(), w: still ? 0 : rr(.12, .5), dl: still ? i * .03 : hid ? rr(.03, .22) : rr(0, .16), ph: rr(0, 6.3), still, bed: to === 'stay' })
      if (x.tint) m.setColorAt(i, col.setRGB(...x.tint)); else if (x.colors) m.setColorAt(i, col.set(x.colors[Math.floor(r() * x.colors.length)])); else { const l = rr(.86, 1.1); m.setColorAt(i, col.setRGB(l, l, l)) }
    }
    inner.add(m); sets.push({ m, list, kind })
  }
  let core, crown, beads
  if (d.vessel === 'handi') { const geo = new T.SphereGeometry(1, 48, 20, 0, 2 * PI, 0, PI / 2); core = new T.Mesh(tint(geo, '#fff'), surface({ a: '#e9c486', b: '#b06a24', rough: .6, scale: 7, bump: .06 })); core.receiveShadow = true; inner.add(core) }
  if (d.splash) {
    const s = d.splash, geo = new T.PlaneGeometry(1, 1, 312, 24); tint(geo, '#fff')
    const mat = liquid(s.c, s.b, { pat: 'crown', glow: .3, bump: .006, rough: .22, env: .5 }); mat.userData.u.uR.value = s.r * v.R; mat.userData.u.uH.value = s.h
    crown = new T.Mesh(geo, mat); crown.frustumCulled = false; crown.position.y = s.y ?? .02; crown.receiveShadow = true; inner.add(crown)
    beads = new T.InstancedMesh(shape('drop'), liq, 13); beads.frustumCulled = false; inner.add(beads)
    beads.userData.a = Array.from({ length: 13 }, (_, k) => { let a = 2 * PI * k / 13; for (let j = 0; j < 20; j++) a = (2 * PI * k - 1.3 * sin(a * 2)) / 13; return a })
  }
  return { id, d, g, inner, sets, core, crown, beads, T: 0, k: 1 }
}

const puff = () => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = rng(5)
  for (let i = 0; i < 46; i++) { const a = r() * 6.3, u = r() * 30, R = 12 + r() * 20, X = 64 + cos(a) * u, Y = 64 + sin(a) * u, g = x.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128) }
  return new T.CanvasTexture(c)
}

export function createStage(canvas, { still = false } = {}) {
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 60)
  { // soft boxes for the reflections in copper, glass and sauce
    const s = new T.Scene(), box = (x, y, z, w, h, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m) }
    s.background = new T.Color('#150d10'); box(-5, 4, 4, 4, 5, '#ffe2bd', 9); box(6, 2.5, 1, 1.6, 6, '#ffd0a0', 8); box(0, 7, -1, 7, 3, '#fff3e4', 6); box(-6, 0, -4, 1.4, 6, '#b9c8ff', 5); box(0, -5, 4, 9, 3, '#7a3a1c', 1.4)
    const p = new T.PMREMGenerator(gl); scene.environment = p.fromScene(s, .03).texture; scene.environmentIntensity = .62; p.dispose()
  }
  const key = new T.DirectionalLight('#ffe9cf', 3.1); key.position.set(-3.2, 6.5, 5.2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -3.6, right: 3.6, top: 4, bottom: -3, near: 1, far: 16 }); key.shadow.bias = -.0008; key.shadow.normalBias = .02; key.shadow.radius = 3
  const rim = new T.DirectionalLight('#ffb070', 2.6); rim.position.set(4, 3, -5)
  const rim2 = new T.DirectionalLight('#ffffff', 1.1); rim2.position.set(-5, 2, -4)
  scene.add(key, key.target, rim, rim2)
  const tex = puff(), steam = Array.from({ length: 15 }, (_, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, blending: T.AdditiveBlending })); s.userData = { o: i / 15, x: sin(i * 9.1), r: i }; s.renderOrder = 5; scene.add(s); return s })
  const cache = new Map(), get = id => { if (!cache.has(id)) { const b = build(id); cache.set(id, b); b.g.visible = false; scene.add(b.g) } return cache.get(id) }
  // A dish is only shown once the graphics card has prepared it, so nothing on screen ever freezes.
  const prepared = new Map(), prepare = id => {
    if (!prepared.has(id)) { const b = get(id); pose(b); const v = b.g.visible; b.g.visible = true; if (b.crown) b.crown.visible = b.beads.visible = true; const wait = gl.compileAsync(b.g, cam, scene); b.g.visible = v; prepared.set(id, wait.catch(() => {})) }
    return prepared.get(id)
  }
  let want = null, cur = null, old = null, dir = 1, now = 0, raf = 0, last = 0, px = 0, py = 0, sx = 0, sy = 0, narrow = 0, dead = false, dpr = min(devicePixelRatio || 1, 1.75), slow = .016, seen = 0
  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return
    gl.setPixelRatio(dpr); gl.setSize(w, h, false); cam.aspect = w / h
    narrow = inout((1.25 - w / h) / .7)
    const need = 5.7 - 1.45 * narrow, hh = max(5.5, need / cam.aspect), dist = hh / 2 / Math.tan(15 * PI / 180)
    cam.position.set(0, .62 + dist * .23, dist * .97); cam.userData.y = .62 + .4 * narrow; cam.updateProjectionMatrix()
  }
  const M = new T.Matrix4(), P = V(), S = V(), A = Q(), B = Q(), tone = new T.Color()
  const pose = b => {
    const t = still ? 3 : b.T - 1
    for (const { m, list } of b.sets) {
      for (let i = 0; i < list.length; i++) {
        const o = list[i], e = ease((t - o.dl) / 1.9) * b.k, w = max(0, t - o.dl)
        P.copy(o.p).lerp(o.p2, e); if (!o.still) { P.y += sin(PI * min(1, e)) * .28; P.x *= 1 + .05 * (1 - Math.exp(-w * .25)) * b.k }
        P.x *= 1 - .4 * narrow * e * (o.bed ? 0 : o.still ? .55 : 1); if (!o.still) P.y += (P.y - 1) * .06 * narrow * e
        if (!o.bed) { P.y += sin(now * .9 + o.ph) * .045 * e; P.x += cos(now * .6 + o.ph) * .03 * e }
        A.copy(o.q).slerp(o.q2, e); B.setFromAxisAngle(o.ax, o.still ? sin(now * .7 + o.ph) * .05 * e * (o.bed ? 0 : 1) : (w * o.w + e * 2.2) * b.k); A.premultiply(B)
        S.copy(o.s); if (o.hid) S.multiplyScalar(max(1e-4, inout(e * 5)))
        m.setMatrixAt(i, M.compose(P, A, S))
      }
      m.instanceMatrix.needsUpdate = true
    }
    const up = ease(max(0, t) / 1.5) * b.k
    if (b.core) b.core.scale.set(1.24 - .05 * up, .7 - .42 * up, 1.24 - .05 * up)
    if (b.crown) {
      const c = up * (1 + .035 * sin(now * 1.3)), u = b.crown.material.userData.u; u.uT.value = max(.0001, c); b.crown.visible = b.beads.visible = c > .02
      b.beads.userData.a.forEach((a, i) => { const [x, y, z] = tip(a, u.uR.value, u.uH.value, c), k = .07 + .035 * sin(i * 7); P.set(x * 1.03, y + b.crown.position.y + .07 + .05 * sin(now * 1.7 + i), z * 1.03); S.set(k, k * 1.25, k); b.beads.setMatrixAt(i, M.compose(P, A.identity(), S)) }); b.beads.instanceMatrix.needsUpdate = true
    }
  }
  const draw = dt => {
    now += dt; sx += (px - sx) * min(1, dt * 4); sy += (py - sy) * min(1, dt * 4)
    if (old) { old.T += dt; old.x += dt; const t = old.x / .62; old.k = 1 - inout(t * 1.25); old.g.position.y = dir * 7.5 * Math.pow(max(0, t - .12), 2.3); old.g.scale.setScalar(1 - .3 * inout(t)); if (t > 1.15) { old.g.visible = false; old = null } else pose(old) }
    if (cur) {
      cur.T += dt; const t = still ? 1 : 1 - Math.pow(1 - min(1, max(0, cur.T - cur.wait) / .95), 3.4), c = cur.d
      cur.g.position.y = -dir * 6 * (1 - t) + sin(now * .8) * .03; cur.g.scale.setScalar(.82 + .18 * t); cur.g.rotation.y = (1 - t) * 1.1 * dir + sx * .3 + (still ? 0 : sin(now * .25) * .07); cur.g.rotation.x = sy * .08; cur.k = 1; pose(cur)
      const b = inout((cur.T - 1) * 2.5) * (1 - inout((cur.T - 2) / 2.5))
      for (const s of steam) {
        const u = s.userData, l = (now * (c.cold ? .05 : .13) + u.o) % 1, base = c.vessel === 'glass' ? 1.2 : .35, up = c.cold ? -1.2 : 3.2
        s.position.set(u.x * (.35 + l * .75) + .15 * sin(now * .7 + u.r), cur.g.position.y + base + l * up, .2 * cos(u.r) - (c.cold ? 0 : c.tilt ? 2.4 : 1.5)); s.scale.setScalar((.8 + l * 1.9) * (1 + b * .7)); s.material.rotation = now * .12 * (u.r % 2 ? 1 : -1) + u.r
        s.material.opacity = sin(PI * l) * (c.steam ?? .3) * (.16 + .34 * b) * t; s.material.color.set(c.smoke && b > .05 ? '#ffc9a0' : '#fff1e2')
      }
      rim.color.lerp(tone.set(c.glow), min(1, dt * 5))
    }
    cam.lookAt(0, cam.userData.y, 0); gl.render(scene, cam)
  }
  const loop = t => {
    raf = 0; if (dead) return; const real = (t - last) / 1000; last = t
    // On a slow phone or laptop, draw fewer pixels rather than fewer frames.
    if (real > 0 && real < .4 && ++seen > 12) { slow = slow * .93 + real * .07; if (slow > .029 && dpr > .8) { dpr = max(.8, dpr * .85); slow = .016; seen = 0; size() } }
    draw(min(.05, max(0, real))); if (!still || now < .5) raf = requestAnimationFrame(loop)
  }
  let paused = false
  const wake = () => { if (!raf && !dead && !paused && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop) } }
  const ro = new ResizeObserver(() => { size(); if (still) { now = 0; wake() } }); ro.observe(canvas); size()
  const vis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0 } else wake() }; document.addEventListener('visibilitychange', vis)
  return {
    async show(id, way = 1) {
      if (dead) return; want = id; await prepare(id); if (want !== id || dead) return
      this.put(id, way)
    },
    put(id, way = 1) {
      if (cur?.id === id) return; dir = way
      if (old) old.g.visible = false
      old = still ? null : cur; if (cur && still) cur.g.visible = false; if (old) old.x = 0
      cur = get(id); if (cur === old) old = null; cur.wait = old ? .3 : 0; cur.T = 0; cur.g.visible = true; if (still) now = 0; wake()
    },
    // Get the next dishes ready one at a time, so the first swipe is smooth.
    warm(ids) { ids = [...ids]; const next = () => { const id = ids.shift(); if (id && !dead) prepare(id).then(() => setTimeout(next, 60)) }; setTimeout(next, 400) },
    replay() { if (cur && !still) { cur.T = .75; cur.wait = 0 } },
    pause(v) { paused = v; if (v) { cancelAnimationFrame(raf); raf = 0 } else { if (still) now = 0; wake() } },
    point(x, y) { px = x; py = y },
    dispose() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); scene.environment?.dispose(); gl.dispose(); gl.forceContextLoss() },
  }
}
