import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { TRIAL_DAYS } from '../../shared/config.ts'
import { BLANK_PLAN, CAFE_PLAN, SAMPLE_PLAN } from '../../shared/floor.ts'
import { Hall } from '../hall/Hall.tsx'
import { Plan2D } from '../hall/Plan2D.tsx'
import { api } from '../lib/api.ts'
import { Button, Field, Logo, useAct, usePageTitle } from '../lib/ui.tsx'
import type { Me } from '../../shared/types.ts'
import './site.css'

const names = new Intl.DisplayNames('en', { type: 'currency' })
export const CURRENCIES = Intl.supportedValuesOf('currency').map(c => [c, `${c}, ${names.of(c)}`] as const)
export const ZONES = [...new Set(['UTC', Intl.DateTimeFormat().resolvedOptions().timeZone, ...Intl.supportedValuesOf('timeZone')])]
export const HALLS = [['hall', 'Dining hall', SAMPLE_PLAN], ['cafe', 'Small café', CAFE_PLAN], ['blank', 'Empty room', BLANK_PLAN]] as const
const home = (m: Me) => (m.role === 'platform' ? '/platform' : m.role === 'kitchen' ? '/app/kitchen' : m.role === 'waiter' ? '/app/floor' : '/app')

export default function Account({ mode }: { mode: 'login' | 'signup' }) {
  const up = mode === 'signup'; usePageTitle(up ? 'Start a free trial' : 'Sign in')
  const go = useNavigate(), { act, busy } = useAct()
  const [f, set] = useState({ name: '', ownerName: '', email: '', password: '', currency: 'USD', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, color: '#ff5a2b', start: 'hall' as (typeof HALLS)[number][0] })
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => set(s => ({ ...s, [k]: e.target.value }))
  const plan = useMemo(() => HALLS.find(h => h[0] === f.start)![2], [f.start])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void act(async () => { const r = await api<{ me: Me }>(up ? '/signup' : '/login', up ? f : { email: f.email, password: f.password }); go(up ? '/app/hall' : home(r.me)) })
  }
  return (
    <main className="account">
      <div>
        <Link to="/" className="home"><Logo /></Link>
        <h1>{up ? 'Set up your restaurant' : 'Sign in'}</h1>
        <p className="dim">{up ? <>Free for {TRIAL_DAYS} days, no card needed. Already set up? <Link to="/login">Sign in</Link></> : <>New here? <Link to="/signup">Start a free trial</Link></>}</p>
        <form className="fields" onSubmit={submit}>
          {up && <>
            <Field label="Restaurant name"><input required minLength={2} maxLength={60} value={f.name} onChange={on('name')} autoComplete="organization" /></Field>
            <Field label="Your name"><input required maxLength={60} value={f.ownerName} onChange={on('ownerName')} autoComplete="name" /></Field>
          </>}
          <Field label="Email"><input type="email" required value={f.email} onChange={on('email')} autoComplete="email" /></Field>
          <Field label="Password" hint={up ? 'At least 8 characters' : undefined}><input type="password" required minLength={up ? 8 : 1} value={f.password} onChange={on('password')} autoComplete={up ? 'new-password' : 'current-password'} /></Field>
          {up && <>
            <div className="fields two">
              <Field label="Currency"><select value={f.currency} onChange={on('currency')}>{CURRENCIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field>
              <Field label="Time zone"><select value={f.tz} onChange={on('tz')}>{ZONES.map(z => <option key={z}>{z}</option>)}</select></Field>
            </div>
            <div className="field"><span>Start your hall map from</span><div className="choices">{HALLS.map(([k, n, p]) => <button type="button" key={k} aria-pressed={f.start === k} onClick={() => set(s => ({ ...s, start: k }))}><Plan2D plan={p} />{n}</button>)}</div></div>
          </>}
          <Button type="submit" kind="main" wide disabled={busy}>{up ? 'Create my restaurant' : 'Sign in'}</Button>
        </form>
      </div>
      <div className="account-hall" aria-hidden="true"><Hall plan={up ? plan : SAMPLE_PLAN} spin locked /></div>
    </main>
  )
}
