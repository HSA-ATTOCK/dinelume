import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { money } from '../../shared/money.ts'
import { crowd, momentAt, slowMoments, type ReplayDay, type Slow } from '../../shared/replay.ts'
import { dayIn, timeIn } from '../../shared/time.ts'
import { Hall, type TableLook } from '../hall/Hall.tsx'
import { api, now } from '../lib/api.ts'
import { Icon } from '../lib/icons.tsx'
import { Button, Empty, IconButton, Segments, Spinner } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

const STEPS = 72, still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const move = (d: string, n: number) => new Date(Date.parse(d + 'T12:00Z') + n * 86400e3).toISOString().slice(0, 10)

/** Plays a whole day of service back in the 3D hall, in one minute. */
export default function Replay() {
  const { s } = useStaff(), today = dayIn(now(), s.restaurant.settings.tz), [pick, setPick] = useState<string | null>(null), [d, setD] = useState<ReplayDay | null>(null), [bad, setBad] = useState(false)
  const load = useCallback(() => { setBad(false); api<ReplayDay>('/staff/replay' + (pick ? '?day=' + pick : '')).then(setD, () => setBad(true)) }, [pick])
  useEffect(load, [load])
  const day = pick ?? d?.date ?? today, go = (x: string) => { if (x && x <= today) { setD(null); setPick(x) } }
  const pickDay = <div className="rp-day"><IconButton n="left" label="Day before" onClick={() => go(move(day, -1))} /><input type="date" aria-label="Day to replay" max={today} value={day} onChange={e => go(e.target.value)} /><IconButton n="right" label="Day after" disabled={day >= today} onClick={() => go(move(day, 1))} /></div>
  return <Page title="Replay" fill actions={pickDay}>{bad ? <Empty icon="play" title="This day did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : !d ? <Spinner text="Rewinding the day" /> : !d.visits.length ? <Empty icon="play" title="No guests on this day" text="Choose another day. Every table you serve is recorded by itself." /> : <Player key={d.date} d={d} />}</Page>
}

const FOR: Record<string, string> = { waiter: 'a waiter', water: 'water', napkins: 'napkins', bill: 'the bill' }
function Player({ d }: { d: ReplayDay }) {
  const { s } = useStaff(), cur = s.restaurant.currency, seats = useMemo(() => Object.fromEntries(s.plan.tables.map(t => [t.id, t.seats])), [s.plan])
  const [t, setT] = useState(d.from), [on, setOn] = useState(() => !still()), [speed, setSpeed] = useState<'1' | '2' | '4'>('1'), [sel, setSel] = useState<Slow | null>(null), at = useRef(d.from)
  const set = (x: number) => { at.current = Math.max(d.from, Math.min(d.to, x)); setT(at.current) }
  useEffect(() => {
    if (!on) return
    let id = 0, last = performance.now(), drawn = 0
    const step = (n: number) => {
      // Skips long gaps, so a hidden tab carries on from where it stopped.
      at.current = Math.min(d.to, at.current + Math.min(250, n - last) / 60e3 * +speed * (d.to - d.from)); last = n
      if (n - drawn > 90 || at.current >= d.to) { drawn = n; setT(at.current) }
      if (at.current >= d.to) setOn(false); else id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [on, speed, d])
  const m = momentAt(d, t, seats), key = JSON.stringify(m.tables)
  // The room is only redrawn when a table changes, not on every tick of the clock.
  const looks = useMemo(() => JSON.parse(key) as Record<string, TableLook>, [key])
  const slow = useMemo(() => slowMoments(d), [d]), people = useMemo(() => crowd(d, STEPS), [d]), top = Math.max(1, ...people), part = (x: number) => ((x - d.from) / (d.to - d.from)) * 100
  const [hh, mm] = timeIn(t, d.tz).split(':').map(Number), hour = Math.round((hh + mm / 60) * 5) / 5, table = (id: string) => s.plan.tables.find(x => x.id === id)?.label ?? '?'
  const say = (x: Slow) => x.kind === 'food' ? `${x.what} for table ${table(x.tableId)} was ${x.minutes} minutes late` : x.kind === 'accept' ? `${x.what} from table ${table(x.tableId)} waited ${x.minutes} minutes to be accepted` : `Table ${table(x.tableId)} waited ${x.minutes} minutes for ${FOR[x.what] ?? x.what}`
  const jump = (x: Slow) => { setOn(false); setSel(x); set(x.at + (x.kind === 'food' ? 5.5 : 1) * 60e3) }
  const play = () => { if (at.current >= d.to) set(d.from); setSel(null); setOn(!on) }
  return <div className="replay">
    <div className="rp-hall"><Hall plan={s.plan} looks={looks} hour={hour} selected={sel?.tableId ?? null} brand={s.restaurant.color} label="The hall at this moment" />
      <div className="rp-clock"><time className="num">{timeIn(t, d.tz)}</time>{sel && <p>{say(sel)}</p>}</div>
      <dl className="rp-now"><div><dt>Guests</dt><dd>{m.guests}</dd></div><div><dt>Tables</dt><dd>{m.taken} of {s.plan.tables.length}</dd></div><div><dt>Orders cooking</dt><dd>{m.cooking}</dd></div><div><dt>Sales</dt><dd>{money(m.sales, cur)}</dd></div></dl>
    </div>
    <div className="rp-bar">
      <button type="button" className="rp-play" onClick={play} aria-label={on ? 'Pause' : t >= d.to ? 'Play again' : 'Play'}><Icon n={on ? 'pause' : 'play'} size={28} /></button>
      <div className="rp-line"><div className="rp-crowd" aria-hidden="true">{people.map((n, i) => <i key={i} className={(i + 0.5) / STEPS * 100 <= part(t) ? 'on' : ''} style={{ height: `${(n / top) * 100}%` }} />)}</div>
        <input type="range" min={d.from} max={d.to} step={60e3} value={t} aria-label="Time of day" aria-valuetext={`${timeIn(t, d.tz)}, ${m.guests} guests`} onChange={e => { setOn(false); setSel(null); set(+e.target.value) }} /><span className="rp-head" style={{ left: `${part(t)}%` }} />
        {slow.map((x, i) => <span key={i} className="rp-mark" style={{ left: `${part(x.at)}%` }} />)}
        <div className="rp-ends"><span>{timeIn(d.from, d.tz)}</span><span>Guests in the room</span><span>{timeIn(d.to, d.tz)}</span></div></div>
      <Segments label="Speed" value={speed} onChange={setSpeed} options={[['1', '1 min'], ['2', '30 sec'], ['4', '15 sec']]} />
    </div>
    <section className="rp-slow"><h2>Where it was slow</h2>{slow.length ? <ol>{slow.map((x, i) => <li key={i}><button type="button" aria-pressed={sel === x} onClick={() => jump(x)}><time className="num">{timeIn(x.at, d.tz)}</time><span>{say(x)}</span></button></li>)}</ol> : <p className="dim">Nothing was late, and nobody waited long. A good day.</p>}</section>
  </div>
}
