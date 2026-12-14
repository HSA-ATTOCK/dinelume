import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import { BRAND, TRIAL_DAYS } from '../../shared/config.ts'
import { SAMPLE_PLAN, type FloorPlan } from '../../shared/floor.ts'
import { money } from '../../shared/money.ts'
import { TONE_LABEL, type Tone } from '../../shared/types.ts'
import { FoodShow } from '../food/FoodShow.tsx'
import { Hall, type TableLook } from '../hall/Hall.tsx'
import { Plan2D } from '../hall/Plan2D.tsx'
import { DishArt } from '../lib/DishArt.tsx'
import { Icon, StarShape } from '../lib/icons.tsx'
import { Avatar, Logo, Segments, usePageTitle } from '../lib/ui.tsx'
import { Film } from './Film.tsx'
import { Talk } from './Talk.tsx'
import './site.css'

// Each table moves through a real dinner, offset so the room is always at different stages.
const DINNER: [Tone, string, number][] = [['free', '', 2], ['ordering', 'Ordering', 2], ['cooking', 'Cooking', 3], ['eating', 'Eating', 4], ['help', 'Water', 1], ['eating', 'Eating', 2], ['bill', 'Wants bill', 1]]
const LINE = DINNER.flatMap(([t, s, n]) => Array.from({ length: n }, () => [t, s] as const))
function useService(plan: FloorPlan) {
  const [tick, set] = useState(0)
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const i = setInterval(() => set(t => t + 1), 2600); return () => clearInterval(i) }, [])
  return useMemo(() => Object.fromEntries(plan.tables.map((t, i) => {
    const [tone, sub] = LINE[(i * 4 + Math.floor((tick + i) / 2)) % LINE.length]
    return [t.id, { tone, sub, seated: tone === 'free' ? 0 : Math.max(1, t.seats - (i % 2)) } as TableLook]
  })), [plan, tick])
}

const STEPS: { name: string; text: string; screen: ReactNode }[] = [
  { name: 'Scan and sit', text: 'Guests scan the code on their table. No app to download. Everyone at the table joins the same order from their own phone.', screen: <div className="ph-center"><div className="ph-table"><span>5</span><Avatar name="Aman" color="#ff6a3d" size={46} /><Avatar name="Riya" color="#5b7cff" size={46} /></div><h4>Table 5</h4><p>Aman and Riya are here</p></div> },
  { name: 'Order together', text: 'Pictures, spice, allergens, sizes and deals are all on the dish. The whole table sees the same order fill up live.', screen: <div className="ph-list">{([['Paneer Makhani', 320, 'curry', 18], ['Hyderabadi Biryani', 380, 'rice', 40], ['Garlic Naan', 70, 'bread', 36], ['Mango Lassi', 120, 'drink', 42]] as const).map(([n, p, k, h]) => <div key={n} className="ph-dish"><DishArt art={{ kind: k, hue: h }} size={54} /><span><b>{n}</b>{money(p * 100, 'INR')}</span><i><Icon n="plus" size={16} /></i></div>)}</div> },
  { name: 'Watch it cook', text: 'A timer set by the real kitchen replaces "how much longer?". While they wait, guests can play, join rewards or get the WiFi.', screen: <div className="ph-center ph-dark"><div className="ph-ring"><b>11:33</b></div><h4>Your food is cooking</h4><p>Order 214</p></div> },
  { name: 'Ask for anything', text: 'Water, napkins, a waiter or the bill in one tap. The table lights up on every staff screen until somebody takes it.', screen: <div className="ph-center"><div className="ph-bell"><Icon n="bell" size={52} /></div><h4>Rahul is on the way</h4><p>Asked for water</p></div> },
  { name: 'Split and pay', text: 'Split evenly, pay for your own dishes, or cover the table. Tips are added before the waiter arrives with the right change.', screen: <div className="ph-center"><h4 className="num">{money(120000, 'INR')}</h4><div className="row">{([['Aman', '#ff6a3d'], ['Riya', '#5b7cff']] as const).map(([n, c]) => <div className="ph-half" key={n}><Avatar name={n} color={c} /><b>{money(60000, 'INR')}</b></div>)}</div><p>Split evenly between two</p></div> },
  { name: 'Leave a review', text: 'One tap, while the meal is still fresh. You see it straight away next to your sales.', screen: <div className="ph-center"><div className="row ph-stars">{[1, 2, 3, 4, 5].map(i => <StarShape key={i} size={36} />)}</div><h4>How was your meal?</h4></div> },
]
const FOOD = [['biryani', 'Biryani', 'Hyderabadi Biryani', 'Saffron rice, chicken and fried onion', 380], ['makhani', 'Makhani', 'Paneer Makhani', 'Paneer in a slow tomato and butter gravy', 320], ['burger', 'Burger', 'House Burger', 'Grilled patty, melted cheese and pickles', 290]].map(([scene, word, name, text, p]) => ({ scene, word, name, text, price: money(+p * 100, 'INR') }) as { scene: string; word: string; name: string; text: string; price: string })
const TICKETS = [['5', '2:14', 'ok', ['4 Garlic Naan', '1 Paneer Tikka']], ['7', '9:40', 'soon', ['3 Paneer Makhani', '1 Dal Makhani']], ['1', '16:05', 'late', ['2 Hyderabadi Biryani']]] as const

const ROOM = Object.fromEntries(SAMPLE_PLAN.tables.map(t => [t.id, { tone: 'cooking' } as TableLook]))
const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`

export default function Landing() {
  usePageTitle('')
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView() }, [])
  const looks = useService(SAMPLE_PLAN), [step, setStep] = useState(0), [view, setView] = useState<'plan' | 'hall'>('plan'), [hour, setHour] = useState(18.25), [seat, setSeat] = useState<string | null>(null)
  return (
    <div className="site">
      <header className="site-head"><Link to="/" aria-label={`${BRAND} home`}><Logo /></Link><nav><a href="#how">How it works</a><a href="#map">Your hall</a><a href="#talk">Talk to us</a></nav><Link to="/login" className="btn btn-ghost small">Sign in</Link></header>

      <section className="hero">
        <div className="hero-hall"><Hall plan={SAMPLE_PLAN} looks={looks} walkTo={[]} spin locked label="A sample restaurant hall in service" /></div>
        <div className="hero-text">
          <h1>See your whole restaurant at a glance</h1>
          <p>{BRAND} builds a live 3D copy of your own hall. Every table lights up with what it needs, from the first scan to the last bill.</p>
          <div className="row wrap"><Link to="/demo" className="btn btn-main"><Icon n="eye" />Try the live demo</Link><a href="#talk" className="btn btn-soft">Talk to us</a></div>
          <ul className="legend">{(['ordering', 'cooking', 'eating', 'help', 'bill'] as Tone[]).map(t => <li key={t} className={`tone tone-${t}`}>{TONE_LABEL[t]}</li>)}</ul>
        </div>
      </section>

      <Film />

      <section className="food-intro"><h2>Your food opens your website</h2><p>Guests see your own dishes first, bursting with what goes into them. Give us your food list and we set it up for you.</p></section>
      <FoodShow items={FOOD} label="Sample food animations" />

      <section id="dinner" className="dinner">
        <div>
          <h2>One dinner, start to finish</h2>
          <ol className="steps">{STEPS.map((s, i) => <li key={s.name}><button type="button" aria-expanded={i === step} onClick={() => setStep(i)}><b>{i + 1}</b><span>{s.name}</span></button><AnimatePresence initial={false}>{i === step && <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>{s.text}</motion.p>}</AnimatePresence></li>)}</ol>
        </div>
        <div className="phone" aria-hidden="true"><AnimatePresence mode="wait"><motion.div key={step} className="phone-in light" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }}>{STEPS[step].screen}</motion.div></AnimatePresence></div>
      </section>

      <section id="map" className="mapped">
        <div className="mapped-text">
          <h2>Not a grid of boxes. Your actual room.</h2>
          <p>Start from a photo of your hall. Mark the corners of the floor, tap each table, and they land where they really stand. Then add the windows, the bar and that one awkward pillar.</p>
          <p>Guests book the exact table they want on the same map.</p>
          <Segments label="View" value={view} onChange={setView} options={[['plan', 'The plan you draw'], ['hall', 'The hall you get']]} />
        </div>
        <div className="mapped-view">{view === 'plan' ? <Plan2D plan={SAMPLE_PLAN} /> : <Hall plan={SAMPLE_PLAN} looks={looks} label="The same plan in 3D" />}</div>
      </section>

      <section className="try">
        <div className="try-text"><h2>Let guests see the view before they book</h2><p>They pick a time and the room changes with it: daylight at lunch, candles at nine. Then they sit down at the table and look around.</p></div>
        <div className="try-view"><Hall plan={SAMPLE_PLAN} looks={ROOM} hour={hour} seat={seat} selected={seat ?? '-'} onSelect={setSeat} label="Choose a table to sit at" /></div>
        <div className="try-bar">
          <label><span className="num">{clock(hour)}</span><input type="range" min={7} max={23} step={0.25} value={hour} aria-label="Time of day" aria-valuetext={clock(hour)} onChange={e => setHour(+e.target.value)} /></label>
          <div className="row"><p className="dim">{seat ? 'Drag to look around.' : 'Tap any table to sit there.'}</p><button type="button" className={`btn ${seat ? 'btn-main' : 'btn-soft'}`} onClick={() => setSeat(seat ? null : 't9')}><Icon n={seat ? 'map' : 'eye'} />{seat ? 'Back to the hall' : 'Sit at table 9'}</button></div>
        </div>
      </section>

      <section className="pass">
        <h2>The kitchen sees what is late before the guest does</h2>
        <div className="rail">{TICKETS.map(([t, time, tone, items]) => <article key={t} className={`ticket ticket-${tone}`}><header><b>Table {t}</b><span className="num">{time}</span></header><ul>{items.map(i => <li key={i}>{i}</li>)}</ul></article>)}</div>
        <ul className="also">
          {([['chef', 'Orders split by station', 'The tandoor sees bread. The bar sees drinks.'], ['merge', 'Move and merge tables', 'Orders, guests and the bill all move with them.'], ['x', 'Sold out in one tap', 'It disappears from every phone straight away.'], ['chart', 'Sales as they happen', 'Busy hours, best dishes and tips, from anywhere.'], ['calendar', 'Bookings without clashes', 'A table can never be promised twice, or booked on a day you are closed.'], ['users', 'A queue without the crowd', 'Walk-in guests scan a code at the door and watch their place move up.'], ['gift', 'Happy hour that runs itself', 'Prices drop and come back on time, on every phone.'], ['globe', 'A website for every restaurant', 'Menu, photos, story and booking, at your own web address if you have one.'], ['bag', 'Takeaway without the phone calls', 'Guests order from your website, pick a time and watch it cook.'], ['bike', 'Delivery with your own drivers', 'Set the areas and fees. Drivers see the address and what to collect.'], ['box', 'Stock that counts itself', 'Each order takes its ingredients away. You hear when something runs low.'], ['coins', 'The profit in every dish', 'See what each plate costs you and what you keep.'], ['clock', 'Shifts, hours and tips', 'Plan the week, clock in on any phone and share tips fairly.'], ['star', 'Guests who come back', 'Rewards, birthday offers, gift cards and their usual order in one tap.'], ['shop', 'All your branches together', 'One login, and sales side by side.'], ['words', 'Speaks your guests\' language', 'Arabic, Urdu, Hindi, French and Spanish, chosen on their own phone.'], ['play', 'Replay the whole evening', 'Watch a day in your 3D hall in one minute and see where it was slow.'], ['spark', 'A waiter that knows the whole menu', 'Guests ask in their own words and add what it suggests.'], ['cube', 'The dish on your own table', 'Guests see it in 3D through their phone camera before they order.'], ['scan', 'A stamp card without paper', 'Guests scan a code at the counter. You stamp with one tap.'], ['sun', 'Tomorrow, worked out tonight', 'Expected guests and what to prepare, from your own past weeks.'], ['mic', 'A kitchen with free hands', 'New orders are read out, and cooks say when a dish is ready.'], ['bell', 'Alerts on a locked phone', 'A waiter hears about a call, even with the phone in a pocket.'], ['wifi', 'Orders without internet', 'Waiters keep taking orders. They are sent when it comes back.'], ['download', 'Installs like an app', 'Phones, tablets and the kitchen screen. No app store.']] as const).map(([i, h, t]) => <li key={h}><Icon n={i} size={26} /><h3>{h}</h3><p>{t}</p></li>)}
        </ul>
      </section>

      <Talk />

      <section className="faq">
        <h2>Good to know</h2>
        {[['How much does it cost?', 'There are no fixed prices. Tell us about your restaurant and we agree a price together.'], ['Can I try it first?', `Yes. Sign up, and we check your restaurant before it opens. Then the first ${TRIAL_DAYS} days are free, with every feature.`], ['Do guests need to install anything?', 'No. The table code opens in the phone browser. Staff can install it on their home screen if they like.'], ['What if a guest has no phone?', 'Staff can take the order on their own screen. It reaches the kitchen the same way.'], ['Can guests pay by card inside the app?', 'Not yet. Guests choose how to pay and a waiter takes it at the table, then marks it as received.'], ['Can someone order from home with an old code?', 'A waiter approves orders before the kitchen sees them, and you can replace any table code at any time.'], ['Which languages and currencies work?', 'Guests can order in English, Arabic, Urdu, Hindi, French or Spanish. Staff screens are in English. You can use any currency and time zone.']].map(([q, a]) => <details key={q}><summary>{q}<Icon n="plus" /></summary><p>{a}</p></details>)}
      </section>
      <footer className="site-foot"><Logo /><p>Walk through it as a guest, a waiter, a chef and an owner.</p><Link to="/demo" className="btn btn-main">Try the live demo</Link></footer>
    </div>
  )
}
