import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api.ts'
import { Button, useAct, useToast } from '../lib/ui.tsx'

interface Sent { id: string; recipient: string; subject: string; created: number; sent: number | null; error: string | null }
const WHEN = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const
/** Whether emails work, and what has gone out lately. */
export function Mails() {
  const [m, set] = useState<{ on: boolean; list: Sent[] } | null>(null), { act, busy } = useAct(), toast = useToast()
  const load = useCallback(() => api('/platform/mails').then(set, () => {}), []); useEffect(() => { void load() }, [load])
  if (!m) return null
  const bad = m.list.filter(x => !x.sent && x.error)
  return <section className="stack mails"><div className="row between wrap"><h2>Emails</h2>{m.on && <Button small disabled={busy} onClick={() => act(async () => { const { to } = await api('/platform/mails/test', {}); toast(`Test sent to ${to}`) })}>Send me a test</Button>}</div>
    {!m.on ? <><p>Emails are off, because no mailbox is connected yet. Everything else works without them.</p><ol><li>In the Google account that should send them, turn on 2-Step Verification.</li><li>Open <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Google app passwords</a> and make one named DineLume.</li><li>In Vercel, open Settings, then Environment Variables. Add <code>MAIL_USER</code> with the Gmail address and <code>MAIL_PASSWORD</code> with the app password.</li><li>Redeploy, then come back here and send yourself a test.</li></ol></>
      : bad.length > 0 ? <p className="blocked" style={{ margin: 0 }}>{bad.length === 1 ? 'One email' : `${bad.length} emails`} did not go out. {bad[0].error}</p>
      : <p className="dim">{m.list.length ? 'Emails are on.' : 'Emails are on. Nothing has been sent yet.'}</p>}
    {m.list.length > 0 && <details onToggle={e => { if (e.currentTarget.open) void load() }}><summary>Latest emails: {m.list.length}</summary><ul className="mail-list">{m.list.map(x => <li key={x.id}><span><b>{x.subject}</b><small className="dim">{x.recipient}</small></span><small className={x.error && !x.sent ? 'mail-bad' : 'dim'}>{x.sent ? `Sent ${new Date(x.sent).toLocaleString([], WHEN)}` : x.error ? 'Not sent' : 'Waiting'}</small></li>)}</ul></details>}
  </section>
}
