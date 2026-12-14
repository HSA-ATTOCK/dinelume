import { useRef, useState } from 'react'
import { BRAND } from '../../shared/config.ts'
import { Icon } from '../lib/icons.tsx'

const CHAPTERS: [at: number, name: string][] = [[12, 'Set up your restaurant'], [88, 'At the table'], [160, 'Your team on a busy night'], [224, 'Paying and coming back'], [278, 'Before guests arrive'], [350, 'Running the business']]
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The full product film. Nothing is downloaded until somebody presses play. */
export function Film() {
  const film = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false), [at, setAt] = useState(0)
  const play = (from?: number) => {
    const v = film.current!
    setOn(true)
    if (from !== undefined) v.currentTime = from
    v.play().catch(() => {})
    v.focus({ preventScroll: true })
    if (from !== undefined) v.scrollIntoView({ block: 'nearest' })
  }
  const now = on ? CHAPTERS.findLastIndex(([t]) => at >= t) : -1
  return (
    <section id="how" className="film">
      <div className="film-text"><h2>How it works</h2><p>See all of {BRAND} in seven minutes, or go straight to the part you care about.</p></div>
      <div className="film-view">
        <video ref={film} poster="/video/how-it-works.jpg" preload="none" playsInline controls={on} tabIndex={on ? 0 : -1} aria-label={`How ${BRAND} works`} onPlay={() => setOn(true)} onTimeUpdate={e => setAt(e.currentTarget.currentTime)}>
          <source src="/video/how-it-works.mp4" type="video/mp4" />
          <track kind="captions" src="/video/how-it-works.vtt" srcLang="en" label="English" />
        </video>
        {!on && <button type="button" className="film-play" onClick={() => play()}><span><Icon n="play" size={34} /></span><b>Play the film</b></button>}
      </div>
      <ol className="film-parts">{CHAPTERS.map(([t, name], i) => <li key={t}><button type="button" aria-current={i === now || undefined} onClick={() => play(t)}><span className="num">{clock(t)}</span>{name}</button></li>)}</ol>
    </section>
  )
}
