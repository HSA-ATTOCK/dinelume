import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { showOf } from '../../shared/scenes.ts'
import type { Menu, Site } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { Button, Field, IconButton, Segments, shrinkPhoto, Spinner, Switch, useAct, useToast } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

const MAX = 12
/** The restaurant's own web address. Pointing it here takes two steps outside this app, so they are spelled out. */
function OwnAddress() {
  const [d, setD] = useState<{ domain: string | null; seen: number | null } | null>(null), [v, setV] = useState(''), { act, busy } = useAct()
  useEffect(() => { api('/staff/domain').then(x => { setD(x); setV(x.domain ?? '') }, () => {}) }, [])
  if (!d) return null
  const save = (domain: string, ok: string) => act(async () => { const x = await api('/staff/domain', { domain }); setD(x); setV(x.domain ?? '') }, ok), root = d.domain?.replace(/^www\./, '') ?? ''
  return <form className="settings" onSubmit={e => { e.preventDefault(); void save(v, 'Address saved') }}><section><h2>Your own web address</h2><p className="dim">If you own an address such as myrestaurant.com, your website can open there.</p><div className="row wrap" style={{ alignItems: 'end' }}><div className="grow"><Field label="Address"><input maxLength={200} placeholder="myrestaurant.com" autoCapitalize="none" value={v} onChange={e => setV(e.target.value)} /></Field></div><Button type="submit" kind="main" disabled={busy || !v.trim() || v === d.domain}>Save address</Button>{d.domain && <Button kind="ghost" disabled={busy} onClick={() => save('', 'Address removed')}>Remove</Button>}</div>
    {d.domain && (d.seen ? <p className="up">{d.domain} is connected. Guests can open your website there.</p> : <><p>We have been told about {d.domain} and will switch it on. You do one thing: sign in where you bought it, open its DNS settings and add these two lines.</p><div className="scroll-x"><table className="t-table"><thead><tr><th scope="col">Type</th><th scope="col">Name</th><th scope="col">Value</th></tr></thead><tbody><tr><th scope="row">A</th><td>@</td><td>76.76.21.21</td></tr><tr><th scope="row">CNAME</th><td>www</td><td>cname.vercel-dns.com</td></tr></tbody></table></div><p className="dim">It can take a few hours. Email for {root} keeps working, because these lines do not touch it.</p></>)}</section></form>
}
export default function WebsitePage() {
  const { s, me } = useStaff(), toast = useToast(), { act, busy } = useAct(), [f, setF] = useState<Site | null>(null), [bad, setBad] = useState(''), [menu, setMenu] = useState<Menu | null>(null)
  const load = () => { setBad(''); api<Site>('/staff/site').then(setF, e => setBad(e.message)) }; useEffect(load, []); useEffect(() => { api<Menu>('/staff/menu').then(setMenu, () => {}) }, [])
  if (!f) return <Page title="Website">{bad ? <div className="stack"><p>{bad}</p><Button onClick={load}>Try again</Button></div> : <Spinner />}</Page>
  const path = '/r/' + s.restaurant.slug, url = location.origin + path, up = (x: Partial<Site>) => setF(v => v && { ...v, ...x }), on = (k: keyof Site) => (e: { target: { value: string } }) => up({ [k]: e.target.value })
  const save = async (next = f, ok = 'Website saved') => { await act(async () => setF(await api<Site>('/staff/site', next)), ok) }
  const send = async (file: File, max: number) => (await api<{ url: string }>('/staff/upload', { data: await shrinkPhoto(file, max) })).url
  const add = (files: File[]) => { const room = MAX - f.photos.length; if (files.length > room) toast(`Up to ${MAX} photos fit. Added the first ${room}.`, true); void act(async () => { for (const x of files.slice(0, room)) { const u = await send(x, 1600); setF(v => v && { ...v, photos: [...v.photos, u] }) } }) }
  const food = menu ? showOf(menu.dishes) : []
  return <Page title="Website" actions={<><a className="btn btn-soft" href={path} target="_blank" rel="noreferrer">{f.on ? 'Open website' : 'Preview'}</a><Button kind="main" disabled={busy} onClick={() => save()}>Save website</Button></>}>
    <section className="plan-now stack"><Switch on={f.on} label={f.on ? 'Your website is on' : 'Your website is off'} onChange={v => void save({ ...f, on: v }, v ? 'Your website is on' : 'Your website is off')} /><div className="row"><p className="grow" style={{ overflowWrap: 'anywhere' }}>{url}</p><IconButton n="copy" label="Copy the website address" onClick={() => navigator.clipboard?.writeText(url).then(() => toast('Address copied'), () => toast('Copying is blocked. Select the address instead.', true))} /></div></section>
    <form className="settings" onSubmit={(e: FormEvent) => { e.preventDefault(); void save() }}>
      <section><h2>First screen</h2><div className="fields"><Field label="Headline" hint="A short line about your food or your place"><input maxLength={80} value={f.headline} onChange={on('headline')} /></Field>
        <div className="field"><span>Main photo</span>{f.hero && <img src={f.hero} alt="Main photo" className="w-hero" />}<div className="row wrap"><label className="btn btn-soft small"><input type="file" accept="image/*" className="sr" onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void act(async () => up({ hero: await send(x, 2000) })) }} />{f.hero ? 'Change photo' : 'Add a photo'}</label>{f.hero && <Button small kind="ghost" onClick={() => up({ hero: null })}>Use the 3D hall instead</Button>}</div>{!f.hero && <p className="dim">Without a photo, your 3D hall opens the page.</p>}</div>
        <div className="field"><span>Look</span><Segments label="Look" value={f.theme} onChange={v => up({ theme: v })} options={[['dark', 'Dark'], ['light', 'Light']]} /></div></div></section>
      <section><h2>Food animations</h2><Switch on={f.food} label="Open the website with my dishes" onChange={v => up({ food: v })} />
        {menu && (food.length > 1 ? <p className="dim">These dishes burst open at the top of your website: {food.map(x => x.dish.name).join(', ')}. Dishes marked popular come first.</p> : <p className="dim">This needs at least two dishes that have an animation. Send us your food list and we will make them for you.</p>)}</section>
      <section><h2>Your story</h2><Field label="About the restaurant" hint="Leave an empty line to start a new paragraph"><textarea rows={8} maxLength={1500} value={f.story} onChange={on('story')} /></Field></section>
      <section><h2>Photos</h2><p className="dim">{f.photos.length} of {MAX}. The first one is shown largest.</p>{f.photos.length > 0 && <ul className="w-photos">{f.photos.map((u, i) => <li key={u}><img src={u} alt={`Photo ${i + 1}`} /><div className="row">{i > 0 && <IconButton n="left" label={`Move photo ${i + 1} earlier`} onClick={() => up({ photos: f.photos.map((x, k) => k === i - 1 ? u : k === i ? f.photos[i - 1] : x) })} />}<IconButton n="trash" label={`Remove photo ${i + 1}`} onClick={() => up({ photos: f.photos.filter(x => x !== u) })} /></div></li>)}</ul>}{f.photos.length < MAX && <label className={`btn btn-soft ${busy ? 'busy' : ''}`} style={{ justifySelf: 'start' }}><input type="file" accept="image/*" multiple className="sr" disabled={busy} onChange={e => { const x = [...e.target.files ?? []]; e.target.value = ''; if (x.length) add(x) }} />Add photos</label>}</section>
      <section><h2>Contact</h2><div className="fields two"><Field label="Email"><input type="email" maxLength={120} value={f.email} onChange={on('email')} /></Field><Field label="WhatsApp" hint="With the country code"><input type="tel" maxLength={30} value={f.whatsapp} onChange={on('whatsapp')} /></Field><Field label="Instagram name"><input maxLength={120} value={f.instagram} onChange={on('instagram')} /></Field><Field label="Facebook link"><input type="url" maxLength={200} value={f.facebook} onChange={on('facebook')} /></Field></div><Field label="Note about opening hours" hint="For example, closed on Mondays. Online booking does not read this note."><input maxLength={120} value={f.hoursNote} onChange={on('hoursNote')} /></Field></section>
      <p className="dim">The name, logo, colour, address, phone and hours come from {me.role === 'owner' ? <Link to="/app/settings">Settings</Link> : 'Settings, which the owner can change'}. Dishes and prices come from the <Link to="/app/menu">Menu</Link>.</p>
      <Button type="submit" kind="main" disabled={busy}>Save website</Button>
    </form>
    {me.role === 'owner' && <OwnAddress />}
  </Page>
}
