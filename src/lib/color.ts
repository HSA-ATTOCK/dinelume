import type { CSSProperties } from 'react'
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const hex = (c: number[]) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
const lum = (h: string) => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)) }
function readable(c: string, bg: string, to: string) { let o = c; for (let t = 0.08; contrast(o, bg) < 4.6 && t <= 1; t += 0.08) o = mix(c, to, t); return o }
/** Any brand colour a restaurant picks stays readable on both light and dark screens. */
export const brandVars = (c: string) => ({
  '--brand': c, '--on-brand': contrast(c, '#ffffff') > contrast(c, '#1d0f1a') ? '#ffffff' : '#1d0f1a',
  '--brand-on-dark': readable(c, '#2d1e2b', '#ffffff'), '--brand-on-light': readable(c, '#f7f1f4', '#1d0f1a'),
}) as CSSProperties
