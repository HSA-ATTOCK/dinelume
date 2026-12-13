import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BRAND } from '../../shared/config.ts'
import { Icon, type IconName } from './icons.tsx'
import { say } from './lang.tsx'

type B = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'soft' | 'ghost' | 'danger'; icon?: IconName; wide?: boolean; small?: boolean }
export const Button = ({ kind = 'soft', icon, wide, small, className = '', children, ...p }: B) => (
  <button type="button" className={`btn btn-${kind} ${wide ? 'wide' : ''} ${small ? 'small' : ''} ${className}`} {...p}>{icon && <Icon n={icon} size={small ? 16 : 19} />}{children}</button>
)
export const IconButton = ({ n, label, className = '', ...p }: { n: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...p}><Icon n={n} /></button>

const ToastCtx = createContext<(m: string, bad?: boolean) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastHost({ children }: { children: ReactNode }) {
  const [list, set] = useState<{ id: number; m: string; bad?: boolean }[]>([]), n = useRef(0)
  const push = useCallback((text: string, bad?: boolean) => {
    const m = say(text), id = ++n.current; set(l => [...l.slice(-2), { id, m, bad }]); setTimeout(() => set(l => l.filter(x => x.id !== id)), bad ? 5500 : 3200)
  }, [])
  return <ToastCtx value={push}>{children}<div className="toasts" role="status" aria-live="polite"><AnimatePresence>{list.map(t => <motion.div key={t.id} layout className={`toast ${t.bad ? 'bad' : ''}`} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, scale: 0.95 }}><Icon n={t.bad ? 'x' : 'check'} size={18} />{t.m}</motion.div>)}</AnimatePresence></div></ToastCtx>
}
/** Runs an action once at a time and reports problems in a toast. */
export function useAct() {
  const toast = useToast(), [busy, set] = useState(false), lock = useRef(false)
  const act = useCallback(async (f: () => Promise<unknown>, ok?: string) => {
    if (lock.current) return false
    lock.current = true; set(true)
    try { await f(); if (ok) toast(ok); return true } catch (e) { toast((e as Error).message, true); return false } finally { lock.current = false; set(false) }
  }, [toast])
  return { act, busy }
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null), id = useId(), close = useRef(onClose); close.current = onClose
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => box.current?.focus())
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
      if (e.key !== 'Tab' || !box.current) return
      const f = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href]')].filter(x => x.offsetParent); if (!f.length) return
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box.current)) { e.preventDefault(); f.at(-1)!.focus() }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus() }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); prev?.focus?.() }
  }, [open])
  return (
    <AnimatePresence>
      {open && <motion.div className="sheet-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={e => e.target === e.currentTarget && onClose()}>
        <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className={`sheet ${wide ? 'sheet-wide' : ''}`} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: 'spring', damping: 32, stiffness: 380 }}>
          <header className="sheet-head"><h2 id={id}>{title}</h2><IconButton n="x" label={say('Close')} onClick={onClose} /></header>
          <div className="sheet-body">{children}</div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>
  )
}
export const Segments = <T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, ReactNode])[]; label: string }) => {
  const id = useId()
  return <div className="segments" role="group" aria-label={label}>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{v === value && <motion.i layoutId={id} className="seg-pill" transition={{ type: 'spring', damping: 30, stiffness: 420 }} />}<span>{t}</span></button>)}</div>
}
export const Stepper = ({ value, onChange, min = 1, max = 50, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) => (
  <div className="stepper" role="group" aria-label={label}><button type="button" aria-label={say('Less')} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon n="minus" size={18} /></button><output>{value}</output><button type="button" aria-label={say('More')} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon n="plus" size={18} /></button></div>
)
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
export const Switch = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => onChange(!on)}><i /><span>{label}</span></button>
export const Avatar = ({ name, color, size = 36 }: { name: string; color: string; size?: number }) => <span className="avatar" style={{ background: color, width: size, height: size, fontSize: size * 0.42 }} title={name}>{[...name][0]?.toUpperCase()}</span>
export const Mark = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2v6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><path d="M7 16a9 9 0 0 1 18 0z" fill="currentColor" /><path d="M9 19h14l5 11H4z" fill="#ff5a2b" /><ellipse cx="16" cy="28" rx="9" ry="2" fill="#ffd08a" /></svg>
)
export const Logo = () => <span className="logo"><Mark />{BRAND}</span>
export const Spinner = ({ text = 'Loading' }: { text?: string }) => <div className="spinner" role="status"><span className="lamp-load"><Mark size={44} /></span><p>{text}</p></div>
export const Problem = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => <main className="problem"><Mark size={52} /><h1>{title}</h1><p>{text}</p>{children}</main>
export const Empty = ({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) => <div className="empty"><Icon n={icon} size={34} /><h3>{title}</h3><p>{text}</p>{children}</div>
export function usePageTitle(t: string) { useEffect(() => { document.title = t ? `${t} | ${BRAND}` : BRAND }, [t]) }
/** Shrinks a photo on the device before sending it. */
export async function shrinkPhoto(file: File, max = 1600): Promise<string> {
  const b = await createImageBitmap(file).catch(() => { throw new Error('That file is not a photo we can read.') })
  const k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas')
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k)
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.84)
}
