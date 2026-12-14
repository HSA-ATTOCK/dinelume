import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import { motion } from 'motion/react'
import type { AskSays } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { canListen, listen, localeOf } from '../lib/voice.ts'
import { Empty, IconButton, Spinner, useAct, useToast } from '../lib/ui.tsx'
import { Columns } from './Overview.tsx'
import { Page } from './Staff.tsx'

type Said = { who: 'user'; text: string } | { who: 'model'; text: string; more: AskSays }
const IDEAS = ['How was last week?', 'Which day is my slowest, and why?', 'Which dish should I take off the menu?', 'What do guests complain about?']
const date = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T12:00Z'))

function Chart({ c }: { c: NonNullable<AskSays['chart']> }) {
  if (c.unit === 'count') { const top = Math.max(1, ...c.bars.map(b => b.v)); return <figure><h2>{c.title}</h2><ol className="best">{c.bars.map(b => <li key={b.label}><span>{b.label}</span><b className="num">{b.v} sold</b><i style={{ width: `${(b.v / top) * 100}%` }} /></li>)}</ol></figure> }
  const day = /^\d{4}-/.test(c.bars[0].label)
  return <Columns title={c.title} every={day ? 3 : c.bars.length > 8 ? 2 : 1} rows={c.bars.map(b => ({ key: b.label, v: b.v, label: day ? date(b.label, { day: 'numeric', month: 'short' }) : c.bars.length > 8 ? b.label.slice(0, 2) : b.label.slice(0, 3), full: day ? date(b.label, { weekday: 'short', day: 'numeric', month: 'short' }) : b.label }))} />
}
/** The owner asks in plain words and gets an answer from the restaurant's own figures. The charts come from the figures, never from the AI. */
export default function AskPage() {
  const first = (useLocation().state as { q?: string } | null)?.q, [on, setOn] = useState<boolean | null>(null), [said, setSaid] = useState<Said[]>([]), [text, setText] = useState(''), [ear, setEar] = useState(false), { act, busy } = useAct(), toast = useToast(), stop = useRef<(() => void) | null>(null), end = useRef<HTMLDivElement>(null), asked = useRef(false)
  const ask = (q: string) => {
    const now = q.trim(); if (!now || busy) return
    const was = said, next: Said[] = [...said, { who: 'user', text: now }]; setSaid(next); setText('')
    void act(async () => { const a = await api<AskSays>('/staff/ask', { turns: next.slice(-11).map(s => ({ who: s.who, text: s.who === 'model' ? [s.text, ...s.more.points].join('\n').slice(0, 1500) : s.text })) }); setSaid([...next, { who: 'model', text: a.say, more: a }]) }).then(ok => { if (!ok) { setSaid(was); setText(now) } })
  }
  useEffect(() => { api<{ on: boolean }>('/staff/ask').then(x => setOn(x.on), () => setOn(true)); return () => stop.current?.() }, [])
  useEffect(() => { if (on && first && !asked.current) { asked.current = true; history.replaceState({ ...history.state, usr: null }, ''); ask(first) } }, [on])
  useEffect(() => { if (said.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [said.length])
  const hear = () => {
    if (ear) return stop.current?.()
    setEar(true); stop.current = listen({ locale: localeOf(''), onText: (x, final) => { setText(x); if (final) ask(x) }, onEnd: why => { setEar(false); stop.current = null; if (why === 'blocked') toast('Allow the microphone for this page, or type instead.', true) } })
  }
  if (on === null) return <Page title="Ask your restaurant"><Spinner /></Page>
  if (!on) return <Page title="Ask your restaurant"><Empty icon="spark" title="Questions are not switched on yet" text="This needs an AI key on the website. Please talk to us to turn it on." /></Page>
  return <Page title="Ask your restaurant"><div className="ask">
    {!said.length && <div className="ask-start"><p>Ask anything about your sales, dishes, guests and reviews. The answer comes from the last 8 weeks of your own figures.</p><div className="chips">{IDEAS.map(i => <button type="button" key={i} onClick={() => ask(i)}>{i}</button>)}</div></div>}
    <div className="ask-talk" role="log" aria-live="polite">{said.map((s, i) => s.who === 'user' ? <h2 key={i} className="ask-q" dir="auto">{s.text}</h2> : <motion.div key={i} className="ask-a" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}><p dir="auto">{s.text}</p>{s.more.points.length > 0 && <ul dir="auto">{s.more.points.map(p => <li key={p}>{p}</li>)}</ul>}{s.more.chart && <Chart c={s.more.chart} />}</motion.div>)}{busy && <p className="dim" role="status">Going through your figures</p>}<div ref={end} /></div>
    <div className="ask-foot"><form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(text) }}><input aria-label="Your question" dir="auto" maxLength={600} enterKeyHint="send" placeholder={ear ? 'Listening' : said.length ? 'Ask something else' : 'Why was Tuesday slow?'} value={text} onChange={e => setText(e.target.value)} />{canListen && !text.trim() || ear ? <IconButton n="mic" label={ear ? 'Stop listening' : 'Speak'} aria-pressed={ear} disabled={busy} onClick={hear} /> : <IconButton n="send" type="submit" className="go" label="Ask" disabled={busy || !text.trim()} />}</form><small className="dim">Google's AI writes the answer and can be wrong, so check big decisions against your reports. It gets your figures and review texts, never guests' names or phone numbers.</small></div>
  </div></Page>
}
