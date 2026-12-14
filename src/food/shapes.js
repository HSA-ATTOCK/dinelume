// The ingredient library. Every ingredient is built once and reused by any dish of any restaurant.
import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const rng = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const { sin, cos, abs, PI, pow, sqrt, min, max, hypot, atan2 } = Math
const smooth = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) }
const hash = (x, y, z) => { const n = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n) }
const n3 = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z), l = (p, q, t) => p + (q - p) * t
  return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), a), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), a), b), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), a), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), a), b), c)
}
const C = new T.Color()
// Colour every point of a shape, either flat or by position.
export const tint = (g, c) => {
  const p = g.attributes.position, a = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { C.set(typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i)) : c); C.toArray(a, i * 3) }
  return g.setAttribute('color', new T.BufferAttribute(a, 3))
}
const warp = (g, f) => { const p = g.attributes.position, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z) } g.computeVertexNormals(); return g }
const weld = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); g.computeVertexNormals(); return g }
const ball = (d = 10) => weld(new T.IcosahedronGeometry(1, d))
const join = (...l) => mergeGeometries(l.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g }))
const box = (x, y, z, r, s = 4) => new RoundedBoxGeometry(x, y, z, s, r)
// A sheet described by two directions, for leaves, cheese, petals and splashes.
const sheet = (nu, nv, f) => {
  const pos = [], uv = [], ix = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...f(i / nu, j / nv)); uv.push(i / nu, j / nv) }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, b, a + 1, b, b + 1, a + 1) }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g
}
// A tube whose thickness changes along a path.
const rope = (path, rad, nu = 24, nv = 10) => {
  const c = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p))), fr = c.computeFrenetFrames(nu), v = new T.Vector3()
  return sheet(nv, nu, (a, t) => { const i = Math.round(t * nu), r = rad(t); c.getPointAt(t, v); v.addScaledVector(fr.normals[i], cos(a * 2 * PI) * r).addScaledVector(fr.binormals[i], -sin(a * 2 * PI) * r); return [v.x, v.y, v.z] })
}
export const lathe = (pts, n = 72) => new T.LatheGeometry(new T.SplineCurve(pts.map(p => new T.Vector2(...p))).getPoints(pts.length * 7), n)
export const latheRaw = (pts, n = 72) => new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), n)
const chunk = (sx, sy, sz, sq, amp, seed, d = 11) => warp(ball(d), v => {
  const m = max(abs(v.x), abs(v.y), abs(v.z)), k = 1 + sq * (1 / m - 1), n = 1 + amp * (n3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7) - .5) * 2 + amp * .5 * (n3(v.x * 5 + seed, v.y * 5, v.z * 5) - .5)
  v.multiplyScalar(k * n); v.x *= sx; v.y *= sy; v.z *= sz
})

export const shapes = {
  rice: () => tint(warp(new T.CapsuleGeometry(.15, .95, 3, 7), v => { const t = v.y / .6; v.x += .09 * t * t; v.multiply(new T.Vector3(1 - .35 * t * t, 1, 1 - .35 * t * t)) }), '#fff'),
  chicken: () => tint(chunk(1, .78, .85, .45, .34, 3, 14), '#d0521a'),
  drumstick: () => {
    const g = warp(new T.LatheGeometry(new T.SplineCurve([[0, -1.15], [.4, -1.08], [.66, -.72], [.68, -.3], [.5, .15], [.27, .55], [.17, .85], [.15, 1.15], [.23, 1.32], [.2, 1.5], [0, 1.52]].map(p => new T.Vector2(...p))).getPoints(60), 40), v => { const k = v.y < .7 ? 1 + .3 * (n3(v.x * 2.2, v.y * 2.2, v.z * 2.2) - .5) : 1; v.x *= k; v.z *= k * .86; v.x += .12 * v.y * v.y })
    return tint(g, (x, y) => y > .86 ? '#ead9bd' : '#c9441a')
  },
  paneer: () => tint(warp(box(1.15, .95, 1.15, .13, 5), v => { v.multiplyScalar(1 + .07 * (n3(v.x * 3 + 9, v.y * 3, v.z * 3) - .5)) }), '#f6dfae'),
  butter: () => tint(box(1.1, .6, 1, .08), '#ffd968'),
  mango: () => tint(warp(box(1, .9, 1, .14, 5), v => v.multiplyScalar(1 + .1 * (n3(v.x * 3, v.y * 3, v.z * 3) - .5))), '#ff8a00'),
  ice: () => tint(warp(box(1, 1, 1, .16, 5), v => v.multiplyScalar(1 + .08 * (n3(v.x * 2, v.y * 2, v.z * 2) - .5))), '#e9f4ff'),
  mint: () => tint(sheet(22, 10, (u, q) => { const v = q * 2 - 1, w = .52 * pow(sin(PI * pow(u, .75)), .8) * (1 + .07 * sin(u * 70)), x = (u - .5) * 1.7; return [x, .26 * abs(v) * w * 2 - .5 * (u - .4) * (u - .4) + .035 * sin(u * 34 - abs(v) * 5) * abs(v), v * w] }), '#3c9a2b'),
  coriander: () => join(
    tint(sheet(60, 8, (u, r) => { const a = (u - .5) * 4.1, k = r * (.42 + .58 * pow(abs(cos(a * 1.5)), .55)) * (1 + .1 * sin(a * 17)); return [k * sin(a), .16 * r * r * sin(a * 5) - .12 * r * r, k * cos(a) + .12] }), '#3fa02c'),
    tint(rope([[0, 0, .15], [.02, .03, -.4], [.12, -.04, -1]], () => .035, 10, 6), '#7dbb4a')),
  basil: () => tint(sheet(20, 12, (u, q) => { const v = q * 2 - 1, w = .6 * pow(sin(PI * pow(u, .85)), .7), x = (u - .5) * 1.6; return [x, .42 * (1 - v * v) * w + -.45 * (u - .5) * (u - .5), v * w] }), '#2f8a25'),
  onion: () => tint(warp(new T.TorusGeometry(.85, .13, 12, 56), v => { const r = hypot(v.x, v.y), a = atan2(v.y, v.x); v.z *= 1.5; v.z += .05 * sin(a * 2 + 1); const k = 1 + .05 * sin(a * 3); v.x *= k; v.y *= k * .94 }), (x, y) => hypot(x, y) > .9 ? '#a83a78' : '#f5dfe9'),
  crisp: () => tint(rope([[-.8, 0, 0], [-.4, .22, .2], [0, .02, .34], [.4, -.2, .1], [.62, .05, -.25], [.4, .25, -.45]], t => .085 * pow(sin(PI * (t * .9 + .05)), .5), 22, 7), '#9a4a14'),
  chilli: () => join(tint(rope([[-1.1, .3, 0], [-.5, .08, .05], [.1, 0, 0], [.7, .1, -.05], [1.15, .36, 0]], t => .2 * pow(1 - t, .55) * smooth(-.15, .12, t) + .004, 30, 14), '#d3160e'), tint(rope([[-1.05, .28, 0], [-1.25, .4, 0], [-1.5, .62, .04]], t => .1 * (1 - t) + .035, 8, 8), '#4d8a2a')),
  greenchilli: () => join(tint(rope([[-1.1, .2, 0], [-.4, .02, .04], [.3, 0, 0], [1.15, .28, 0]], t => .17 * pow(1 - t, .55) * smooth(-.15, .12, t) + .004, 30, 14), '#4c9a1f'), tint(rope([[-1.05, .18, 0], [-1.25, .3, 0], [-1.45, .5, .04]], t => .09 * (1 - t) + .03, 8, 8), '#6da53c')),
  lemon: () => { const g = new T.CylinderGeometry(1, 1, .24, 48, 1); g.rotateX(PI / 2); return tint(g, '#ffd21f') },
  wedge: () => { // a lemon wedge: rind outside, flesh on the two cut faces
    const A = 1.15, f = s => sheet(20, 10, (u, r) => { const t = (u - .5) * PI, z = sin(t) * 1.15 * r, x = cos(t) * .86 * r; return s > 0 ? [x * cos(A / 2), x * sin(A / 2), z] : [x * cos(A / 2), -x * sin(A / 2), z] })
    const rind = sheet(20, 8, (u, w) => { const t = (u - .5) * PI, a = (w - .5) * A; return [cos(t) * .87 * cos(a), cos(t) * .87 * sin(a), sin(t) * 1.16] })
    return tint(join(f(1), f(-1), rind), (x, y, z) => { const r = hypot(hypot(x, y) / .87, z / 1.16); return r > .985 ? '#f7bd0c' : r > .86 ? '#fff3c0' : '#f6d02e' })
  },
  tomato: () => { const g = new T.CylinderGeometry(1, 1, .2, 56, 1); return tint(g, '#e0301c') },
  pepper: () => tint(sheet(16, 10, (u, v) => { const a = (u - .5) * 1.5; return [sin(a) * .8, cos(a) * .8 - .6 + .04 * sin(v * 9), (v - .5) * 1.1] }), '#2f9a2e'),
  anise: () => join(...Array.from({ length: 8 }, (_, i) => { const g = new T.SphereGeometry(1, 12, 8); g.scale(.46, .15, .17); warp(g, v => { v.y += v.x > 0 ? .14 * v.x : 0; v.z *= 1 - .9 * max(0, v.x) }); g.translate(.5, 0, 0); g.rotateY(i * PI / 4); return tint(g, '#6e3414') }), ...Array.from({ length: 8 }, (_, i) => { const g = new T.SphereGeometry(.09, 8, 6); g.translate(.5, .13, 0); g.rotateY(i * PI / 4); return tint(g, '#c98a3a') })),
  cinnamon: () => tint(sheet(60, 8, (u, v) => { const s = u < .5 ? 1 : -1, t = abs(u - .5) * 2, a = t * 7.5, r = .24 - .16 * t; return [s * (.2 - r * cos(a) * .9), r * sin(a) + .02 * n3(u * 30, v * 8, 1), (v - .5) * 2.4] }), '#8f4a20'),
  cardamom: () => tint(warp(new T.SphereGeometry(1, 30, 18), v => { const a = atan2(v.z, v.x), k = 1 + .09 * abs(sin(a * 4.5)); v.x *= .42 * k; v.z *= .42 * k }), '#93a94e'),
  cashew: () => tint(rope([[-.62, .34, 0], [-.58, -.08, 0], [-.2, -.36, 0], [.24, -.34, 0], [.56, -.04, 0], [.56, .3, 0]], t => .27 * pow(sin(PI * (t * .94 + .03)), .42), 22, 14), '#f2d9a4'),
  garlic: () => tint(warp(new T.SphereGeometry(1, 20, 14), v => { v.x *= .62 * (1 - .4 * v.y); v.z *= .16; v.y *= .9; v.x += .12 * v.y * v.y }), '#fbeecb'),
  pistachio: () => tint(chunk(1, .16, .3, .2, .2, 5, 5), '#9dbb43'),
  saffron: () => tint(rope([[-1, 0, 0], [-.3, .16, .1], [.4, -.08, 0], [1, .15, -.1]], t => .035 + .03 * t, 12, 5), '#c93308'),
  petal: () => tint(sheet(12, 10, (u, q) => { const v = q * 2 - 1, w = .72 * pow(sin(PI * pow(u, .5) * .96 + .04), .6), x = (u - .5) * 1.5; return [x, .5 * v * v * w + .4 * (u - .5) * (u - .5), v * w] }), '#e0467a'),
  pepperoni: () => tint(warp(new T.CylinderGeometry(1, .96, .16, 40, 1), v => { const r = hypot(v.x, v.z); if (r > .5) v.y += .13 * r * r }), '#9c2413'),
  olive: () => tint(new T.TorusGeometry(.62, .34, 14, 28), '#2c2430'),
  mushroom: () => { const s = new T.Shape(); s.moveTo(-.2, -.85); s.quadraticCurveTo(-.16, -.3, -.24, -.06); s.lineTo(-.86, -.1); s.bezierCurveTo(-1.02, .7, 1.02, .7, .86, -.1); s.lineTo(.24, -.06); s.quadraticCurveTo(.16, -.3, .2, -.85); s.closePath(); return tint(new T.ExtrudeGeometry(s, { depth: .12, bevelEnabled: true, bevelSize: .04, bevelThickness: .04, bevelSegments: 2, curveSegments: 12 }), '#ecd9bd') },
  sesame: () => tint(warp(new T.SphereGeometry(1, 8, 6), v => { v.x *= .62 * (1 - .35 * v.y); v.z *= .34 }), '#f7e2b0'),
  pickle: () => { const g = new T.CylinderGeometry(1, 1, .18, 48, 1); return tint(warp(g, v => { const a = atan2(v.z, v.x), k = 1 + .045 * sin(a * 16); v.x *= k; v.z *= k; v.y += .06 * sin(a * 2) }), '#7c9a2c') },
  strawberry: () => join(tint(warp(new T.SphereGeometry(1, 32, 24), v => { const y = v.y; const k = .82 * (1 - .42 * smooth(.2, -1, y)) * (1 + .03 * n3(v.x * 4, y * 4, v.z * 4)); v.x *= k; v.z *= k; v.y = y * 1.05 }), '#d8142a'), ...Array.from({ length: 7 }, (_, i) => { const g = sheet(6, 4, (u, q) => { const v = q * 2 - 1; return [.1 + u * .72, .99 - .5 * u * u + .1 * sin(u * 3), v * .17 * sin(PI * pow(u, .7))] }); g.rotateY(i * .9); return tint(g, '#4a9a2c') })),
  blob: () => tint(new T.SphereGeometry(1, 18, 14), '#fff'),
  kebab: () => { const g = weld(new T.CapsuleGeometry(.36, 2.5, 14, 36)); g.rotateZ(PI / 2); return tint(warp(g, v => { const k = 1 + .2 * (n3(v.x * 2.4, v.y * 3, v.z * 3) - .5) + .07 * sin(v.x * 7.5); v.y *= k; v.z *= k }), '#8a4522') },
  skewer: () => { const g = new T.CylinderGeometry(.035, .035, 4.3, 10); g.rotateZ(PI / 2); return tint(g, '#d8d2cc') },
  naan: () => tint(warp(ball(34), v => { const rr = hypot(v.x, v.z), b = n3(v.x * 3.4 + 4, 0, v.z * 3.4), c = n3(v.x * 8, 2, v.z * 8); const t = .05 + .09 * b * b * 2 * (1 - rr * .6) + .035 * c + .05 * smooth(.6, .95, rr); v.y = (v.y > 0 ? 1 : -.4) * t * sqrt(abs(v.y)) * 1.6 + .1 * sin(v.x * 1.6) * v.x; const z = v.z; v.z *= 1 - .24 * smooth(-.4, 1.1, v.x); v.x *= 1.35 + .06 * sin(z * 5) }), '#cf8c42'),
  jamun: () => tint(chunk(1, .96, 1, 0, .05, 8, 14), '#6a2c0c'),
  buntop: () => tint(warp(new T.SphereGeometry(1, 56, 36), v => { v.y = v.y > 0 ? v.y * .74 : v.y * .13; const k = 1 + .02 * n3(v.x * 3, v.y * 3, v.z * 3); v.x *= k; v.z *= k }), (x, y, z) => y < -.05 ? '#f4d9a4' : y < .06 ? '#e7b265' : '#c2701f'),
  bunbase: () => tint(warp(new T.CylinderGeometry(.97, .93, .3, 56, 5), v => { if (abs(v.y) > .13) { v.x *= .97; v.z *= .97 } }), (x, y) => y > .12 ? '#f4d9a4' : '#c97c2b'),
  patty: () => tint(warp(weld(new T.CylinderGeometry(1, 1, .34, 72, 6)), v => { const a = atan2(v.z, v.x), r = hypot(v.x, v.z), k = 1 + .07 * (n3(v.x * 5, v.y * 5, v.z * 5) - .5) - .25 * v.y * v.y * 4 * .25; v.x *= k; v.z *= k; v.y += .05 * n3(v.x * 6, 3, v.z * 6) * r + .01 * a * 0 }), '#6b3014'),
  cheese: () => tint(sheet(30, 30, (u, v) => { const x = (u - .5) * 1.86, z = (v - .5) * 1.86, r = hypot(x, z), d = max(0, r - .93); return [x * (1 - .2 * d), -1.15 * d - .25 * d * d, z * (1 - .2 * d)] }), '#ffb01c'),
  lettuce: () => tint(sheet(110, 12, (u, r) => { const a = u * 2 * PI, k = .25 + .95 * r, e = r * r; return [cos(a) * k * (1 + .05 * sin(a * 7)), e * (.13 * sin(a * 15 + 2 * r) + .07 * sin(a * 31)) - .06 * e, sin(a) * k] }), '#69b031'),
  slice: () => { // an eighth of a pizza
    const top = sheet(18, 30, (u, r) => { const a = (u - .5) * PI / 4 * .985, crust = smooth(.82, .9, r) * smooth(1.02, .95, r); return [r * cos(a), .05 + .13 * crust * (1 + .3 * (n3(u * 8, r * 5, 1) - .5)) + .02 * n3(r * 14, u * 8, 2), -r * sin(a)] })
    const bot = sheet(18, 8, (u, r) => { const a = (.5 - u) * PI / 4 * .985; return [r * cos(a), -.02, -r * sin(a)] })
    const side = s => sheet(30, 2, (r, h) => { const a = s * PI / 8 * .985, c = smooth(.82, .9, r) * smooth(1.02, .95, r), q = s > 0 ? h : 1 - h; return [r * cos(a), -.02 + q * (.075 + .13 * c), -r * sin(a)] })
    const rim = sheet(18, 5, (u, h) => { const a = (u - .5) * PI / 4 * .985, b = .06 * sin(h * PI); return [(1 + b) * cos(a), -.02 + h * .1, -(1 + b) * sin(a)] })
    return tint(join(top, bot, side(1), side(-1), rim), '#fff')
  },
  chip: () => tint(box(.26, .26, 2.3, .05, 3), '#f2bb45'),
}
