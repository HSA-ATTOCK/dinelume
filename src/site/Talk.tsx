import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { TRIAL_DAYS } from '../../shared/config.ts'
import { api } from '../lib/api.ts'
import { Icon } from '../lib/icons.tsx'
import { Button, Field, useAct } from '../lib/ui.tsx'

/** No price list: a restaurant says what it needs, and the price is agreed person to person. */
export function Talk() {
  const { act, busy } = useAct(), [sent, setSent] = useState(false), [f, set] = useState({ restaurant: '', name: '', contact: '', tables: '', message: '' })
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => set(v => ({ ...v, [k]: e.target.value }))
  const send = async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/talk', { ...f, tables: f.tables ? +f.tables : null }))) setSent(true) }
  return (
    <section id="talk" className="talk">
      <div>
        <h2>Let's agree a price that suits you</h2>
        <p>Every restaurant is different, so there is no price list. Tell us about yours, and we will talk it through and settle on a price together.</p>
        <p>You get every feature, whatever your size.</p>
        <p>Want to look around first? <Link to="/signup">Try it free for {TRIAL_DAYS} days</Link></p>
      </div>
      {sent ? <div className="talk-sent" role="status" ref={e => e?.scrollIntoView({ block: 'center' })}><Icon n="check" size={34} /><h3>We have your message</h3><p>We will get back to you on {f.contact}.</p></div> : <form className="fields" onSubmit={send}>
        <Field label="Restaurant name"><input required minLength={2} maxLength={60} value={f.restaurant} onChange={on('restaurant')} autoComplete="organization" /></Field>
        <Field label="Your name"><input required maxLength={60} value={f.name} onChange={on('name')} autoComplete="name" /></Field>
        <Field label="Phone, WhatsApp or email"><input required maxLength={120} value={f.contact} onChange={on('contact')} /></Field>
        <Field label="How many tables? (optional)"><input type="number" inputMode="numeric" min={1} max={999} value={f.tables} onChange={on('tables')} /></Field>
        <Field label="Anything we should know? (optional)"><textarea rows={3} maxLength={1000} value={f.message} onChange={on('message')} /></Field>
        <Button type="submit" kind="main" wide disabled={busy}>Send message</Button>
      </form>}
    </section>
  )
}
