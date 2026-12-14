// Turns a food scene into one small GLB file that phones can put on a real table. Runs in a browser, started by scripts/ar.mjs.
// The food gets its colours from code on the graphics card, which phones' AR viewers cannot run, so that code paints one picture here.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js'
import { MeshoptSimplifier } from 'meshoptimizer'
import { build, vessel } from '../../src/food/stage.js'
import { NOISE, PAT } from '../../src/food/materials.js'

const SIZE = 1024
/** How wide or high each thing really is, in metres for one unit of the scene. */
const REAL = { handi: .062, karahi: .055, bowl: .044, slate: .062, board: .056, glass: .049, none: .085 }
/** The most triangles for one piece. */
const MOST = { rice: 16, sesame: 12, pistachio: 14, saffron: 12, garlic: 40, cardamom: 30, coriander: 46, mint: 44, basil: 60, petal: 30, crisp: 36, cashew: 70, chicken: 260, drumstick: 420, paneer: 160, butter: 70, kebab: 1900, skewer: 40, onion: 260, wedge: 160, lemon: 140, chilli: 130, greenchilli: 130, pepper: 60, greenpepper: 60, tomato: 160, naan: 1500, jamun: 420, buntop: 900, bunbase: 360, patty: 900, cheese: 500, lettuce: 1300, pickle: 120, slice: 620, pepperoni: 90, olive: 60, mushroom: 90, vessel: 2600, glass: 2000, core: 500 }
/** Tiny things get one colour each and share their corners, which keeps the file small. */
const FLAT = new Set(['rice', 'sesame', 'pistachio', 'saffron'])
const FEWER = { rice: 640 }

/** Minced meat pressed onto a skewer by hand: ridges from the fingers, and no straight line. */
function pressed(geo) {
  const g = mergeVertices(geo.deleteAttribute('normal').deleteAttribute('uv'), 1e-3), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, y), k = 1 + .13 * Math.sin(x * 8.5 + .7 * Math.sin(a)) + .07 * Math.sin(x * 4.1 + a * 2) + .05 * Math.sin(x * 17 + a * 5); p.setXYZ(i, x, y * k, z * k) }
  g.computeVertexNormals(); return g
}
function lighter(geo, most, kind) {
  // Long thin strips would smear the picture, so they are cut up first.
  const g = mergeVertices(kind === 'vessel' ? new TessellateModifier(.4, 6).modify(geo.clone()) : kind === 'kebab' ? pressed(new TessellateModifier(.11, 7).modify(geo.clone())) : geo.clone(), 1e-4), idx = new Uint32Array(g.index.array)
  if (idx.length / 3 > most) g.setIndex(new T.BufferAttribute(MeshoptSimplifier.simplify(idx, new Float32Array(g.attributes.position.array), 3, most * 3, 1)[0], 1))
  return g
}

/** Every visible piece of the dish as it stands on the table, before it bursts open. */
function pieces(id) {
  const b = build(id), list = [], M = new T.Matrix4(), one = new T.Color('#fff')
  const mesh = (m, kind) => { m.updateMatrix(); list.push({ geo: m.geometry, kind, look: m.material, at: m.matrix.clone(), tint: one, n: 0 }) }
  const group = (v, dy = 0) => v.g.children.forEach(m => { m.position.y += dy; mesh(m, m.material.userData.look.clear ? 'glass' : 'vessel') })
  group({ g: b.inner.children[0] })
  if (b.d.vessel === 'none') group(vessel('board'), -.12)
  if (b.core) { b.core.scale.set(1.24, .7, 1.24); mesh(b.core, 'core') }
  for (const { m, list: l, kind } of b.sets) {
    l.forEach((o, i) => { if (o.hid || (FEWER[kind] && i % Math.ceil(980 / FEWER[kind]) && i % 2)) return; const c = new T.Color(); m.getColorAt(i, c); list.push({ geo: m.geometry, kind, look: m.material, at: M.compose(o.p, o.q, o.s).clone(), tint: c, n: i }) })
  }
  return { list, real: REAL[b.d.vessel] }
}

/** Paints triangles into the picture with the same code that colours the food on screen. */
function painter() {
  const gl = new T.WebGLRenderer({ preserveDrawingBuffer: true }); gl.setPixelRatio(1); gl.setSize(SIZE, SIZE, false); gl.autoClear = false; gl.setClearColor('#808080', 1); gl.outputColorSpace = T.LinearSRGBColorSpace
  const cam = new T.Camera(), mats = new Map()
  const mat = pat => {
    if (!mats.has(pat)) mats.set(pat, new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uA: { value: null }, uB: { value: null }, uF: { value: null } },
      vertexShader: 'attribute vec3 aP;attribute vec2 aQ;attribute vec3 aC;attribute float aS;varying vec3 vP;varying vec2 vQ;varying vec3 vColor;varying float vS;void main(){vP=aP;vQ=aQ;vColor=aC;vS=aS;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec3 vP;varying vec2 vQ;varying vec3 vColor;varying float vS;uniform vec3 uA,uB;uniform vec4 uF;\n${NOISE}
        void main(){float hgt=fbm(vP*uF.x*2.5+vS);float rgh=.5;vec3 col=vColor*mix(uA,uB,smoothstep(.3,.7,fbm(vP*uF.x+vS)));
        ${pat === 'glass' ? '' : PAT[pat]}
        if(uF.z>0.){float ck=fbm(vP*uF.w+vS*2.+7.);float c=smoothstep(.72-.3*uF.z,.84-.22*uF.z,ck);col=mix(col,vec3(.05,.022,.015),c*.92);}
        col=pow(clamp(col*(.8+.4*clamp(hgt,0.,1.)),0.,1.),vec3(1.22))*.86;
        gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.);}` }))
    return mats.get(pat)
  }
  return { gl, start: () => gl.clear(), draw(look, tri) {
    const g = new T.BufferGeometry(), n = tri.length; if (!n) return
    const a = { position: new Float32Array(n * 9), aP: new Float32Array(n * 9), aQ: new Float32Array(n * 6), aC: new Float32Array(n * 9), aS: new Float32Array(n * 3) }
    tri.forEach((t, i) => { for (let k = 0; k < 3; k++) { const j = i * 3 + k; a.position.set([t.xy[k][0] / SIZE * 2 - 1, t.xy[k][1] / SIZE * 2 - 1, 0], j * 3); a.aP.set(t.p[k], j * 3); a.aQ.set(t.q[k], j * 2); a.aC.set(t.c[k], j * 3); a.aS[j] = t.s } })
    for (const [k, v] of Object.entries(a)) g.setAttribute(k, new T.BufferAttribute(v, v.length / (n * 3)))
    const m = mat(look.userData.look.pat), u = look.userData.u; m.uniforms.uA.value = u.uA.value; m.uniforms.uB.value = u.uB.value; m.uniforms.uF.value = u.uF.value; m.uniformsNeedUpdate = true
    const x = new T.Mesh(g, m); x.frustumCulled = false; const s = new T.Scene(); s.add(x); gl.render(s, cam); g.dispose()
  } }
}

const sub = (a, b) => a.map((x, i) => x - b[i]), far = (f0, f1, f2, x, y) => f0.map((v, i) => v + (f1[i] - v) * x + (f2[i] - v) * y)
const brush = painter()
// Smaller pictures. Nobody sees the difference on a plate.
const blob = OffscreenCanvas.prototype.convertToBlob; OffscreenCanvas.prototype.convertToBlob = function (o) { return blob.call(this, { ...o, quality: .8 }) }
const toBlob = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (f, type) { return toBlob.call(this, f, type, .8) }

export async function bake(id) {
  await MeshoptSimplifier.ready
  const { list, real } = pieces(id), small = new Map()
  // Pieces of one kind share their patch of the picture, in a few variants, so it stays sharp.
  const islands = new Map(), jobs = []
  for (const p of list) {
    const gk = p.geo.uuid; if (!small.has(gk)) small.set(gk, lighter(p.geo, MOST[p.kind] ?? 120, p.kind))
    p.g = small.get(gk)
    const many = list.filter(x => x.geo === p.geo).length, v = many > 12 ? p.n % 3 : p.n % 4, key = FLAT.has(p.kind) ? `${gk}:${p.tint.getHexString()}:${p.look.uuid}` : `${gk}:${p.look.uuid}:${v}`
    p.island = key; if (islands.has(key)) continue
    const g = p.g, P = g.attributes.position, Q = g.attributes.uv, C = g.attributes.color, size = new T.Vector3().setFromMatrixScale(p.at), tri = []
    const get = (a, i, n) => a ? Array.from({ length: n }, (_, k) => a.array[i * n + k]) : [0, 0]
    if (FLAT.has(p.kind)) { const pos = get(P, 0, 3), c = get(C, 0, 3).map((x, k) => x * p.tint.toArray()[k]); tri.push({ p: [pos, pos, pos], q: [[.5, .5], [.5, .5], [.5, .5]], c: [c, c, c], s: 0, area: 0 }) }
    else for (let i = 0; i < g.index.count; i += 3) {
      const ix = [0, 1, 2].map(k => g.index.getX(i + k)), pp = ix.map(j => get(P, j, 3)), e1 = new T.Vector3(...sub(pp[1], pp[0])).multiply(size), e2 = new T.Vector3(...sub(pp[2], pp[0])).multiply(size)
      tri.push({ p: pp, q: ix.map(j => get(Q, j, 2)), c: ix.map(j => get(C, j, 3).map((x, k) => x * p.tint.toArray()[k])), s: v * 1.37, area: e1.cross(e2).length() / 2 })
    }
    islands.set(key, tri); jobs.push({ look: p.look, tri })
  }
  // Two triangles fill one square. Squares are 4, 8, 16, 32 or 64 dots wide, and the finest size that still fits wins.
  const all = jobs.flatMap(j => { const o = []; for (let i = 0; i < j.tri.length; i += 2) o.push([j.tri[i], j.tri[i + 1]]); return o })
  const side = (pair, d) => { const a = Math.max(...pair.filter(Boolean).map(t => t.area)); return 2 ** Math.min(6, Math.max(2, Math.round(Math.log2(Math.max(1, Math.sqrt(a * 2) * d))))) }
  let d = 400; while (all.reduce((n, p) => n + side(p, d) ** 2, 0) > SIZE * SIZE * .995) d *= .97
  const sorted = all.map(p => ({ p, s: side(p, d) })).sort((a, b) => b.s - a.s); let cell = 0
  for (const { p, s } of sorted) {
    // The place of a square on a curve that keeps neighbours together.
    let n = cell / 16, x = 0, y = 0; for (let b = 0; n; b++) { x |= (n & 1) << b; y |= ((n >> 1) & 1) << b; n >>= 2 } x *= 4; y *= 4; cell += s * s
    const e = .6, A = [[x + e, y + e], [x + s - 2 * e - .4, y + e], [x + e, y + s - 2 * e - .4]], B = [[x + s - e, y + s - e], [x + 2 * e + .4, y + s - e], [x + s - e, y + 2 * e + .4]]
    const put = (t, uv, full) => { if (!t) return; t.uv = uv.map(([a, b]) => [a / SIZE, b / SIZE]); const w = uv[1][0] - uv[0][0], h = uv[2][1] - uv[0][1], at = full.map(([a, b]) => [(a - uv[0][0]) / w, (b - uv[0][1]) / h]); t.xy = full; t.p = at.map(([a, b]) => far(...t.p, a, b)); t.q = at.map(([a, b]) => far(...t.q, a, b)); t.c = at.map(([a, b]) => far(...t.c, a, b)) }
    put(p[0], A, p[1] ? [[x, y], [x + s, y], [x, y + s]] : [[x, y], [x + 2 * s, y], [x, y + 2 * s]]); put(p[1], B, [[x + s, y + s], [x, y + s], [x + s, y]])
  }
  brush.start(); for (const j of jobs.sort((a, b) => Math.max(...b.tri.map(t => t.area)) - Math.max(...a.tri.map(t => t.area)))) brush.draw(j.look, j.tri)
  const pic = document.createElement('canvas'); pic.width = pic.height = SIZE; pic.getContext('2d').drawImage(brush.gl.domElement, 0, 0)
  const tex = new T.CanvasTexture(pic); tex.colorSpace = T.SRGBColorSpace; tex.flipY = true; tex.userData.mimeType = 'image/jpeg'; tex.generateMipmaps = true; tex.name = id

  // All pieces with the same kind of shine become one shape.
  const parts = new Map()
  for (const p of list) {
    const l = p.look.userData.look, name = l.clear ? 'glass' : l.metal ? 'metal' : l.rough < .3 ? 'shiny' : 'matte'
    if (!parts.has(name)) parts.set(name, { p: [], n: [], u: [], i: [] })
    const o = parts.get(name), P = p.g.attributes.position, N = p.g.attributes.normal, ix = p.g.index, tri = islands.get(p.island), nm = new T.Matrix3().getNormalMatrix(p.at), a = new T.Vector3(), flat = FLAT.has(p.kind)
    const add = (j, uv) => { a.fromBufferAttribute(P, j).applyMatrix4(p.at); o.p.push(a.x, a.y, a.z); a.fromBufferAttribute(N, j).applyMatrix3(nm).normalize(); if (!a.lengthSq()) a.set(0, 1, 0); o.n.push(a.x, a.y, a.z); o.u.push(uv[0], uv[1]); return o.p.length / 3 - 1 }
    if (flat) { const t = tri[0].uv, uv = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3], seen = new Map(); for (let k = 0; k < ix.count; k++) { const j = ix.getX(k); if (!seen.has(j)) seen.set(j, add(j, uv)); o.i.push(seen.get(j)) } }
    else for (let k = 0; k < ix.count; k++) o.i.push(add(ix.getX(k), tri[Math.floor(k / 3)].uv[k % 3]))
  }
  const root = new T.Group(); root.name = id
  let low = Infinity; for (const o of parts.values()) for (let i = 1; i < o.p.length; i += 3) low = Math.min(low, o.p[i])
  let tris = 0
  for (const [name, o] of parts) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(o.p.map((v, i) => (i % 3 === 1 ? v - low : v) * real), 3)); g.setAttribute('normal', new T.Float32BufferAttribute(o.n, 3))
    if (name !== 'glass') g.setAttribute('uv', new T.Float32BufferAttribute(o.u, 2))
    g.setIndex(o.i); tris += o.i.length / 3
    const m = new T.MeshStandardMaterial(name === 'glass' ? { color: '#eef6ff', transparent: true, opacity: .22, roughness: .05 } : { map: tex, roughness: { metal: .32, shiny: .24, matte: .5 }[name], metalness: name === 'metal' ? .9 : 0 })
    m.side = T.DoubleSide; m.name = name; const x = new T.Mesh(g, m); x.name = name; if (name === 'glass') x.renderOrder = 2; root.add(x)
  }
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false })
  return { glb, tris, dots: d }
}
window.bake = async id => { const r = await bake(id), b = new Uint8Array(r.glb); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return { tris: r.tris, dots: Math.round(r.dots), glb: btoa(s) } }
window.ready = true
