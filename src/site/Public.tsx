import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { motion } from 'motion/react'
import { BRAND } from '../../shared/config.ts'
import { money } from '../../shared/money.ts'
import { allDay, dayList, happyWhat } from '../../shared/hours.ts'
import { showOf } from '../../shared/scenes.ts'
import type { SiteDish, SitePage } from '../../shared/types.ts'
import { FoodShow } from '../food/FoodShow.tsx'
import { Spice } from '../guest/MenuTab.tsx'
import { Hall, type TableLook } from '../hall/Hall.tsx'
import { api } from '../lib/api.ts'
import { MAKER } from '../lib/own.ts'
import { brandVars } from '../lib/color.ts'
import { DishPic } from '../lib/DishArt.tsx'
import { Problem, Sheet, Spinner } from '../lib/ui.tsx'
import './public.css'

/** A restaurant's own website. Everything on it comes from its menu, hall map, settings and website page. */
export default function Public({ own }: { own?: string }) {
  const { slug = own ?? '' } = useParams(), [p, setP] = useState<SitePage | null>(null), [bad, setBad] = useState(''), [open, setOpen] = useState<string | null>(null), [flat, setFlat] = useState(false)
  useEffect(() => { setP(null); setBad(''); api<SitePage>('/site/' + slug).then(setP, e => setBad(e.message)) }, [slug])
  useEffect(() => { if (p) document.title = p.restaurant.name }, [p])
  const looks = useMemo(() => Object.fromEntries((p?.plan.tables ?? []).map(t => [t.id, { tone: 'cooking' } as TableLook])), [p])
  const show = useMemo(() => { const l = p?.site.food ? showOf(p.dishes) : []; return l.length > 1 ? l.map(({ dish: d, scene }) => ({ scene: scene.id, word: scene.word, name: d.name, text: d.description, price: money(d.sizes[0]?.price ?? d.price, p!.restaurant.currency) })) : [] }, [p])
  if (bad) return <Problem title="This website is not available" text={bad} />
  if (!p) return <div style={{ height: '100dvh' }}><Spinner /></div>
  const { restaurant: r, site: s } = p, cur = r.currency, book = '/book/' + r.slug, bookable = p.plan.tables.length > 0, away = r.takeawayOn || r.deliveryOn
  const order = r.deliveryOn ? (r.takeawayOn ? 'Order takeaway or delivery' : 'Order delivery') : 'Order takeaway'
  const price = (d: SiteDish) => d.sizes.length ? d.sizes.map(z => `${z.name} ${money(z.price, cur)}`).join(', ') : money(d.price, cur)
  const stars = p.dishes.filter(d => d.popular).slice(0, 4), sections = p.categories.map(c => ({ ...c, list: p.dishes.filter(d => d.categoryId === c.id) })).filter(c => c.list.length)
  const name = r.logo ? <img src={r.logo} alt={r.name} /> : <span>{r.name}</span>
  const food = show.length > 0 && !flat
  const nav = <nav className="pub-nav" aria-label="Main"><a href="#top" className="pub-name">{name}</a><div>{sections.length > 0 && <a href="#menu">Menu</a>}{s.photos.length > 0 && <a href="#photos">Photos</a>}<a href="#visit">Visit</a></div></nav>
  return <div className={`pub ${s.theme === 'light' ? 'light' : ''}`} style={brandVars(r.color)}>
    {p.preview && <p className="pub-preview">Only you can see this page. Turn it on under Website in your app.</p>}
    {food && <FoodShow id="top" items={show} label="From our menu" onFail={() => setFlat(true)} action={bookable ? <Link className="btn btn-main" to={book}>Book a table</Link> : away ? <Link className="btn btn-main" to={'/order/' + r.slug}>{order}</Link> : undefined}>{nav}</FoodShow>}
    <header className={`pub-hero ${s.hero ? 'photo' : ''}`}>
      {s.hero ? <motion.img className="pub-photo" src={s.hero} alt="" initial={{ scale: 1.08 }} animate={{ scale: 1 }} transition={{ duration: 2.4, ease: 'easeOut' }} /> : bookable && <div className="pub-hall"><Hall plan={p.plan} looks={looks} brand={r.color} locked spin label={`The hall at ${r.name}`} /></div>}
      {food ? <span /> : nav}
      <div className="pub-lead" id={food ? undefined : 'top'}><h1>{s.headline || r.tagline || r.name}</h1>{s.headline && r.tagline && <p>{r.tagline}</p>}<div className="row wrap">{bookable && <Link className="btn btn-main" to={book}>Book a table</Link>}{away && sections.length > 0 && <Link className="btn btn-soft" to={'/order/' + r.slug}>{order}</Link>}{sections.length > 0 && <a className="btn btn-soft" href="#menu">See the menu</a>}</div></div>
    </header>
    <main>
      {s.story && <section className="pub-story"><h2>About {r.name}</h2><div>{s.story.split(/\n\s*\n/).map((t, i) => <p key={i}>{t}</p>)}</div></section>}
      {stars.length > 1 && <section className="pub-stars"><h2>What people order most</h2><ul>{stars.map(d => <li key={d.id}><span className="pub-plate"><DishPic dish={d} /></span><h3>{d.name}</h3><p>{d.description}</p></li>)}</ul></section>}
      {p.happy && <section className="pub-happy"><h2>{p.happy.name}</h2><p>{happyWhat(p.happy, p.categories)}. {dayList(p.happy.days)}{allDay(p.happy) ? '' : `, ${p.happy.from} to ${p.happy.to}`}.</p></section>}
      {sections.length > 0 && <section className="pub-menu" id="menu"><h2>Menu</h2>{away && <p className="pub-away">{r.deliveryOn ? (r.takeawayOn ? 'Collect it hot, or we bring it to your door.' : 'We bring it to your door.') : 'Order ahead and collect it hot.'} <Link to={'/order/' + r.slug}>{order}</Link></p>}<div>{sections.map(c => <section key={c.id}><h3>{c.name}</h3><ul>{c.list.map(d => <li key={d.id}><span className="pub-dish"><DishPic dish={d} /></span><div><b>{d.name}</b>{d.description && <p>{d.description}</p>}<small>{d.veg ? 'Vegetarian' : 'Non-vegetarian'}{d.allergens.length > 0 && `. Contains ${d.allergens.join(', ').toLowerCase()}`} <Spice n={d.spice} /></small></div><span className="num pub-price">{price(d)}</span></li>)}</ul></section>)}</div></section>}
      {s.photos.length > 0 && <section className="pub-photos" id="photos"><h2>Photos</h2><ul>{s.photos.map((u, i) => <li key={u}><button type="button" onClick={() => setOpen(u)} aria-label={`Open photo ${i + 1}`}><img src={u} alt="" loading="lazy" /></button></li>)}</ul></section>}
      {bookable && <section className={`pub-book ${s.hero ? 'with-hall' : ''}`}><div><h2>Choose your own table</h2><p>See the real hall, find the spot you like and book it. No phone call needed.</p><div className="row wrap"><Link className="btn" to={book}>Book a table</Link>{r.queueOn && <Link className="pub-queue" to={'/queue/' + r.slug}>Already here? Join the queue</Link>}</div></div>{s.hero && <div className="pub-book-hall"><Hall plan={p.plan} looks={looks} brand={r.color} locked label={`The hall at ${r.name}`} /></div>}</section>}
      <section className="pub-visit" id="visit"><h2>Visit us</h2><dl>
        <div><dt>Open</dt><dd>{r.open} to {r.close}{r.closedDays.length > 0 && <p>Closed on {dayList(r.closedDays)}</p>}{s.hoursNote && <p>{s.hoursNote}</p>}</dd></div>
        {r.address && <div><dt>Address</dt><dd>{r.address}<a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${r.address}`)}`} target="_blank" rel="noreferrer">Open in Maps</a></dd></div>}
        {(r.phone || s.whatsapp || s.email) && <div><dt>Contact</dt><dd>{r.phone && <a href={'tel:' + r.phone.replace(/[^\d+]/g, '')}>{r.phone}</a>}{s.whatsapp && <a href={'https://wa.me/' + s.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>}{s.email && <a href={'mailto:' + s.email}>{s.email}</a>}</dd></div>}
        {(s.instagram || s.facebook) && <div><dt>Follow</dt><dd>{s.instagram && <a href={'https://www.instagram.com/' + s.instagram} target="_blank" rel="noreferrer">Instagram</a>}{s.facebook && <a href={s.facebook} target="_blank" rel="noreferrer">Facebook</a>}</dd></div>}
      </dl></section>
      {bookable && <Link className="btn btn-main pub-sticky" to={book}>Book a table</Link>}
    </main>
    <footer className="pub-foot"><span>{r.name}</span><small>Powered by <a href={MAKER}>{BRAND}</a></small></footer>
    <Sheet open={!!open} onClose={() => setOpen(null)} title={r.name} wide>{open && <img className="pub-big" src={open} alt="" />}</Sheet>
  </div>
}
