import * as THREE from 'three'
import type { FloorFinish } from '../../shared/floor.ts'

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const }
const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647

/** One texture tile covers 2 by 2 metres. */
export function floorTexture(finish: FloorFinish, width: number, depth: number) {
  const [c, g] = canvas(512, 512), r = seeded(42)
  const fill = (col: string) => { g.fillStyle = col; g.fillRect(0, 0, 512, 512) }
  if (finish === 'wood') {
    for (let row = 0; row < 8; row++) for (let k = -1; k < 2; k++) {
      const x = k * 340 + (row % 2) * 170 + r() * 12, y = row * 64, l = 23 + r() * 9
      g.fillStyle = `hsl(${14 + r() * 8} 38% ${l}%)`; g.fillRect(x, y, 338, 62)
      g.strokeStyle = `hsla(14,45%,${l - 9}%,.5)`
      for (let i = 0; i < 5; i++) { const yy = y + 8 + r() * 46; g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + 110, yy + r() * 8 - 4, x + 220, yy - r() * 8 + 4, x + 338, yy); g.stroke() }
      g.fillStyle = '#0a0508'; g.fillRect(x + 338, y, 2, 64); g.fillRect(x, y + 62, 342, 2)
    }
  } else if (finish === 'tile') {
    fill('#171016')
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#4a3a46' : `hsl(318 12% ${17 + r() * 3}%)`; g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124) }
  } else if (finish === 'marble') {
    fill('#8b7d88')
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(${r() > 0.5 ? '255,245,250' : '60,45,60'},${0.06 + r() * 0.2})`; g.lineWidth = 0.5 + r() * 4; g.beginPath()
      let x = r() * 512, y = r() * 512; g.moveTo(x, y)
      for (let k = 0; k < 5; k++) { x += r() * 160 - 60; y += r() * 160 - 60; g.lineTo(x, y) }
      g.stroke()
    }
    g.strokeStyle = '#5c4f5a'; g.lineWidth = 2; g.strokeRect(0, 0, 512, 512); g.strokeRect(0, 0, 256, 256); g.strokeRect(256, 256, 256, 256)
  } else {
    fill(finish === 'carpet' ? '#4b1f33' : '#4a434a')
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,235,245' : '0,0,0'},${r() * 0.07})`; g.fillRect(r() * 512, r() * 512, 2, 2) }
    if (finish === 'carpet') {
      g.strokeStyle = '#8a4a5e66'; g.lineWidth = 3
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * 128 + 64, y = j * 128 + 64; g.beginPath(); g.moveTo(x, y - 50); g.lineTo(x + 50, y); g.lineTo(x, y + 50); g.lineTo(x - 50, y); g.closePath(); g.stroke() }
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(width / 2, depth / 2); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

let glow: THREE.Texture | null = null
export function glowTexture() {
  if (glow) return glow
  const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,.4)'); gr.addColorStop(0.7, 'rgba(255,255,255,.09)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  return (glow = new THREE.CanvasTexture(c))
}
let beam: THREE.Texture | null = null
export function beamTexture() {
  if (beam) return beam
  const [c, g] = canvas(4, 128), gr = g.createLinearGradient(0, 0, 0, 128)
  gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128)
  return (beam = new THREE.CanvasTexture(c))
}
export function labelTexture(label: string, sub: string, color: string, strong: boolean) {
  const [c, g] = canvas(384, 176), small = '600 34px "Onest Variable", sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = small
  const subW = sub ? g.measureText(sub).width + 44 : 0
  g.font = `700 ${label.length > 3 ? 48 : 68}px "Unbounded Variable", sans-serif`
  const w = Math.min(376, Math.max(subW, g.measureText(label).width + 56, 110)), high = sub ? 150 : 100, y = (176 - high) / 2
  g.beginPath(); g.roundRect((384 - w) / 2, y, w, high, 34)
  g.fillStyle = strong ? color : 'rgba(21,12,20,.86)'; g.fill()
  g.lineWidth = 5; g.strokeStyle = color; g.stroke()
  g.fillStyle = strong ? '#1d0f1a' : '#faf5f3'; g.fillText(label, 192, y + 52)
  if (sub) { g.font = small; g.fillStyle = strong ? '#1d0f1a' : color; g.fillText(sub, 192, y + 114) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}
