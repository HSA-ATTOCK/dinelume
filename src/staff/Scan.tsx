import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import type { Scanned } from '../../shared/types.ts'
import { money, toMinor } from '../../shared/money.ts'
import { CardFace } from '../site/Card.tsx'
import { api, now, type ApiError } from '../lib/api.ts'
import { chime } from '../lib/sound.ts'
import { Button, Empty, Field, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

type Reader = (v: HTMLVideoElement) => Promise<string | null>
/** Phones with a built-in reader use it. The others, such as iPhones, load a small one. */
async function openReader(): Promise<Reader> {
  const D = (window as unknown as { BarcodeDetector?: { new (o: object): { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }; getSupportedFormats: () => Promise<string[]> } }).BarcodeDetector
  if (D && (await D.getSupportedFormats().catch((): string[] => [])).includes('qr_code')) { const d = new D({ formats: ['qr_code'] }); return async v => (await d.detect(v))[0]?.rawValue ?? null }
  const { default: read } = await import('jsqr'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  return async v => {
    const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k
    if (!c.width) return null
    g.drawImage(v, 0, 0, c.width, c.height); const p = g.getImageData(0, 0, c.width, c.height)
    return read(p.data, p.width, p.height)?.data ?? null
  }
}
/** Looks through the camera until it reads a code. The same code is not told twice within a few seconds. */
function Camera({ onCode }: { onCode: (text: string) => void }) {
  const v = useRef<HTMLVideoElement>(null), [bad, setBad] = useState(''), [n, again] = useState(0), cb = useRef(onCode); cb.current = onCode
  useEffect(() => {
    let dead = false, stream: MediaStream | undefined, timer = 0, last = '', at = 0
    void (async () => {
      setBad('')
      if (!navigator.mediaDevices) return setBad('This browser cannot use the camera here. Type the phone number below.')
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
        if (dead) return stream.getTracks().forEach(t => t.stop())
        const el = v.current!, read = await openReader(); el.srcObject = stream; await el.play()
        const look = async () => {
          if (dead) return
          const code = document.hidden ? null : await read(el).catch(() => null)
          if (code && !dead && (code !== last || Date.now() - at > 4000)) { last = code; at = Date.now(); cb.current(code) }
          timer = window.setTimeout(look, 120)
        }
        void look()
      } catch (e) { if (!dead) setBad((e as Error).name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this page in your browser, then try again.' : 'We could not find a camera. Type the phone number below.') }
    })()
    return () => { dead = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [n])
  return <div className="scan-cam">{bad ? <div className="stack"><p>{bad}</p><Button small onClick={() => again(n + 1)}>Try the camera again</Button></div> : <><video ref={v} playsInline muted aria-label="Camera" /><i aria-hidden="true" /></>}</div>
}

const ago = (ms: number) => { const m = Math.floor(ms / 60e3); return m < 1 ? 'just now' : m < 2 ? 'a minute ago' : m < 60 ? `${m} minutes ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago` }
export default function Scan() {
  const { s, menu } = useStaff(), r = s.restaurant, g = r.settings, dish = menu.dishes.find(d => d.id === g.rewardDishId) ?? null, stamps = g.rewardMode === 'visits', need = stamps ? g.rewardVisits : g.rewardThreshold
  const { act, busy } = useAct(), [m, setM] = useState<Scanned | null>(null), [phone, setPhone] = useState(''), [name, setName] = useState<string | null>(null), [amount, setAmount] = useState(''), [note, setNote] = useState(''), [code, setCode] = useState('')
  const open = useCallback((x: Scanned) => { setM(x); setName(null); setAmount(''); setNote(''); setCode('') }, []), done = () => { setM(null); setPhone(''); setName(null); setCode(''); setNote('') }
  const seen = (text: string) => {
    const card = /\/c\/([\w-]{6,60})$/.exec(text)?.[1]
    if (!card) { navigator.vibrate?.([60, 60, 60]); void act(async () => { throw new Error('That is not a loyalty card.') }); return }
    void act(async () => { open(await api<Scanned>('/staff/scan', { card })); navigator.vibrate?.(60) })
  }
  const find = (e: FormEvent) => { e.preventDefault(); void act(async () => {
    try { open(await api<Scanned>(name === null ? '/staff/scan' : '/staff/scan/new', name === null ? { phone } : { phone, name })) } catch (x) { if ((x as ApiError).status === 404) setName(''); else throw x }
  }) }
  const unit = toMinor(1, r.currency), paid = Math.round(Number(amount) * unit) || 0, adds = Math.floor(paid / unit / 10), soon = !!m?.stampedAt && now() - m.stampedAt < 600e3, full = !!m && m.have >= need
  const give = (path: 'stamp' | 'reward') => act(async () => { const x = await api<Scanned>('/staff/' + path, { phone: m!.phone, ...path === 'stamp' && !stamps ? { amount: paid } : {} }); open(x); setNote(path === 'reward' ? `Reward given. ${x.have} ${stamps ? 'stamps' : 'points'} left.` : stamps ? `Stamped. ${x.have} of ${need}.` : `${x.have - m!.have} points added.`); chime('ready'); navigator.vibrate?.(100) })
  if (!dish) return <Page title="Loyalty cards"><Empty icon="gift" title="No reward chosen yet" text="Choose the free dish and how many stamps it takes. The owner does this on the Settings page, under Rewards." /></Page>
  return <Page title="Loyalty cards">
    <div className="scan">{!m ? <>
      <Camera onCode={seen} />
      <div className="stack"><p className="dim">Point the camera at the code on the guest's card.</p>
        <form className="stack" onSubmit={find}><Field label="Or find them by phone number"><input type="tel" required minLength={7} maxLength={30} value={phone} onChange={e => { setPhone(e.target.value); setName(null) }} /></Field>
          {name !== null && <><p role="status">Nobody with this number has a card yet. Make one now?</p><Field label="Name"><input autoFocus required maxLength={40} value={name} onChange={e => setName(e.target.value)} /></Field></>}
          <div className="row"><Button type="submit" kind={name === null ? 'soft' : 'main'} icon={name === null ? 'search' : 'plus'} disabled={busy}>{name === null ? 'Find' : 'Make a card'}</Button></div></form></div>
    </> : <>
      <CardFace r={{ name: r.name, logo: r.logo } as Parameters<typeof CardFace>[0]['r']} mode={g.rewardMode} have={m.have} need={need} dish={dish} who={m.name || m.phone} />
      <div className="stack">
        <div className="scan-who"><h2>{m.name || m.phone}</h2><p className="dim">{m.phone}. {m.visits ? `${m.visits} ${m.visits === 1 ? 'visit' : 'visits'}${m.lastAt ? `, last one ${ago(now() - m.lastAt)}` : ''}.` : 'New here.'}</p></div>
        {note && <p className="scan-done" role="status">{note}</p>}
        {full && <Button kind="main" icon="gift" wide disabled={busy} onClick={() => void give('reward')}>Give the free {dish.name}</Button>}
        {soon ? !note && <p className="scan-soon">Already {stamps ? 'stamped' : 'counted'} {ago(now() - m.stampedAt!)}.</p> : stamps ? <Button kind={full ? 'soft' : 'main'} icon="check" wide disabled={busy} onClick={() => void give('stamp')}>Add a stamp</Button>
          : <form className="stack" onSubmit={e => { e.preventDefault(); void give('stamp') }}><Field label={`What did they pay? (${r.currency})`} hint={adds ? `Adds ${adds} ${adds === 1 ? 'point' : 'points'}.` : `One point for every ${money(toMinor(10, r.currency), r.currency)}.`}><input type="number" inputMode="decimal" required min={10} step="any" value={amount} onChange={e => setAmount(e.target.value)} /></Field><Button type="submit" kind={full ? 'soft' : 'main'} icon="plus" disabled={busy || !adds}>Add the points</Button></form>}
        {code ? <figure className="scan-code"><img src={'data:image/svg+xml;utf8,' + encodeURIComponent(code)} alt="Code that opens this guest's card" /><figcaption>The guest scans this to open the card on their own phone.</figcaption></figure> : <Button kind="ghost" icon="qr" onClick={() => void QRCode.toString(`${location.origin}/c/${m.card}`, { type: 'svg', margin: 1, color: { dark: '#1d0f1a', light: '#ffffff' } }).then(setCode)}>Open the card on their phone</Button>}
        <Button icon="scan" onClick={done}>Next guest</Button>
        <p className="dim">Bills paid at a table add {stamps ? 'a stamp' : 'points'} by themselves. Scan here for guests who pay at the counter.</p>
      </div></>}
    </div>
  </Page>
}
