import { api } from './api.ts'
import { keep, kept } from './keep.ts'

const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** `home`: an iPhone gives alerts only to apps on the home screen. */
export type Push = 'on' | 'off' | 'blocked' | 'home' | 'no'
const worker = () => navigator.serviceWorker.getRegistration()
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i])

export async function pushState(): Promise<Push> {
  if (!able) return apple && !standalone ? 'home' : 'no'
  if (Notification.permission === 'denied') return 'blocked'
  const w = await worker(); if (!w) return 'no'
  return kept('alerts') && Notification.permission === 'granted' && await w.pushManager.getSubscription() ? 'on' : 'off'
}
/** Asks for permission, so call it from a tap. */
export async function pushOn(): Promise<Push> {
  const said = await Notification.requestPermission()
  if (said !== 'granted') return said === 'denied' ? 'blocked' : 'off'
  await register(); keep('alerts', true); return 'on'
}
async function register() {
  if (!await worker()) throw new Error('Open the app again, then turn alerts on.')
  const w = await navigator.serviceWorker.ready, key = bytes((await api<{ key: string }>('/staff/push')).key)
  let s = await w.pushManager.getSubscription()
  if (s && !same(s.options.applicationServerKey, key)) { await s.unsubscribe(); s = null }
  s ??= await w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => { throw new Error('This browser could not turn alerts on. Try Chrome, or add the app to your home screen.') })
  const j = s.toJSON(); await api('/staff/push', { endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth })
}
/** Phones change their address now and then, and a login can move to another branch, so the server hears it again each time. */
export async function pushAgain() { if (able && kept('alerts') && Notification.permission === 'granted') await register().catch(() => {}) }
export async function pushOff() {
  keep('alerts', null); if (!able) return
  const s = await (await worker())?.pushManager.getSubscription(); if (!s) return
  await api('/staff/push/off', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe().catch(() => {})
}
