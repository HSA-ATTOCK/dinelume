import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Me } from '../../shared/types.ts'
import { SAMPLE_PLAN } from '../../shared/floor.ts'
import { Hall } from '../hall/Hall.tsx'
import { api } from '../lib/api.ts'
import { Button, Field, Logo, useAct, usePageTitle } from '../lib/ui.tsx'
import { home } from './Account.tsx'
import './site.css'

const Frame = ({ title, children }: { title: string; children: ReactNode }) => <main className="account">
  <div><Link to="/" className="home"><Logo /></Link><h1>{title}</h1>{children}</div>
  <div className="account-hall" aria-hidden="true"><Hall plan={SAMPLE_PLAN} spin locked /></div>
</main>

export function Forgot() {
  usePageTitle('Forgotten password')
  const [email, set] = useState(''), [sent, setSent] = useState(false), { act, busy } = useAct()
  if (sent) return <Frame title="Check your email"><p role="status">If {email} has a login here, a link to choose a new password is on its way. It works once, for one hour.</p><p className="dim">Nothing after a few minutes? Look in your spam folder, or <button type="button" className="link" onClick={() => setSent(false)}>try again</button>.</p><Link className="btn btn-soft" to="/login">Back to sign in</Link></Frame>
  return <Frame title="Forgotten password"><p className="dim">Type the email you sign in with. We will send you a link to choose a new password.</p>
    <form className="fields" onSubmit={(e: FormEvent) => { e.preventDefault(); void act(async () => { await api('/forgot', { email }); setSent(true) }) }}>
      <Field label="Email"><input type="email" required value={email} onChange={e => set(e.target.value)} autoComplete="email" /></Field>
      <Button type="submit" kind="main" wide disabled={busy}>Send me a link</Button>
    </form><p className="dim"><Link to="/login">Back to sign in</Link></p></Frame>
}

export function Reset() {
  usePageTitle('Choose a password')
  const [token] = useState(() => location.hash.slice(1)), [password, set] = useState(''), { act, busy } = useAct(), go = useNavigate()
  if (!token) return <Frame title="This link is not complete"><p>Open the link from your email again, or ask for a new one.</p><Link className="btn btn-main" to="/forgot">Ask for a new link</Link></Frame>
  return <Frame title="Choose a password"><p className="dim">You will be signed in straight away, and signed out everywhere else.</p>
    <form className="fields" onSubmit={(e: FormEvent) => { e.preventDefault(); void act(async () => { const { me } = await api<{ me: Me }>('/reset', { token, password }); go(home(me), { replace: true }) }) }}>
      <Field label="New password" hint="At least 8 characters"><input type="password" required minLength={8} value={password} onChange={e => set(e.target.value)} autoComplete="new-password" /></Field>
      <Button type="submit" kind="main" wide disabled={busy}>Save and sign in</Button>
    </form><p className="dim">Link too old? <Link to="/forgot">Ask for a new one</Link></p></Frame>
}
