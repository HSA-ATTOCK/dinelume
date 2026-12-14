import { useCallback, useEffect, useState } from 'react'
import type { Billing, Invoice } from '../../shared/types.ts'
import { money } from '../../shared/money.ts'
import { api, now } from '../lib/api.ts'
import { Button, Empty, Field, Sheet, Spinner, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

export const dayOf = (at: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(at)
export const invoiceState = (i: Invoice, at = now()) => i.paid ? `Paid ${dayOf(i.paid)}` : i.said ? 'We are checking your payment' : i.due < at ? `Late since ${dayOf(i.due)}` : `Pay by ${dayOf(i.due)}`
/** What the restaurant owes for this software. */
export default function BillingPage() {
  const { s } = useStaff(), r = s.restaurant, [b, setB] = useState<Billing | null>(null), [bad, setBad] = useState(false), [pay, setPay] = useState<Invoice | null>(null), [ref, setRef] = useState(''), { act, busy } = useAct()
  const load = useCallback(() => { setBad(false); api<Billing>('/staff/billing').then(setB, () => setBad(true)) }, []); useEffect(load, [load])
  if (!b) return <Page title="Billing">{bad ? <Empty icon="bill" title="This did not load" text="Check the connection and try again."><Button onClick={load}>Try again</Button></Empty> : <Spinner />}</Page>
  const days = Math.max(0, Math.ceil((r.trialEnds - now()) / 86400e3)), open = b.invoices.filter(i => !i.paid)
  return <Page title="Billing">
    <section className="plan-now stack"><h2>{b.price ? `${money(b.price, b.currency)} every month` : r.status === 'trial' ? 'Free trial' : 'No price agreed yet'}</h2><p>{r.status === 'trial' ? `${days} ${days === 1 ? 'day' : 'days'} left in your free trial. ${b.price ? 'The first invoice comes after that.' : 'To carry on after that, talk to us about a price.'}` : b.next ? `The next invoice comes on ${dayOf(b.next)}, by email and on this page.` : 'Invoices appear here once we have agreed a price.'}</p></section>
    {open.length > 0 && (b.how || b.link) && <section className="stack"><h2>How to pay</h2>{b.how && <p style={{ whiteSpace: 'pre-line' }}>{b.how}</p>}{b.link && <a className="btn btn-main" style={{ justifySelf: 'start' }} href={b.link} target="_blank" rel="noreferrer">Open the payment page</a>}</section>}
    <section className="stack"><h2>Invoices</h2>{b.invoices.length ? <ul className="k-list">{b.invoices.map(i => <li key={i.id} className="k-row"><span className="grow"><b>Invoice {i.number}</b><small className="dim">{dayOf(i.from)} to {dayOf(i.to)}</small></span><span className="k-have"><b className="num">{money(i.amount, i.currency)}</b><small className={!i.paid && !i.said && i.due < now() ? 'late-text' : 'dim'}>{invoiceState(i)}</small></span>{!i.paid && <Button small kind={i.said ? 'soft' : 'main'} onClick={() => { setRef(i.ref); setPay(i) }}>{i.said ? 'Change details' : 'I have paid'}</Button>}</li>)}</ul> : <p className="dim">No invoices yet.</p>}</section>
    <Sheet open={!!pay} onClose={() => setPay(null)} title={`Invoice ${pay?.number}`}>{pay && <form className="fields" onSubmit={async e => { e.preventDefault(); if (await act(() => api(`/staff/billing/${pay.id}/said`, { ref }), 'Thank you. We will check it')) { setPay(null); load() } }}><p>Tell us how you paid {money(pay.amount, pay.currency)}, so we can find it.</p><Field label="Payment number or note"><input required maxLength={120} value={ref} placeholder="Bank transfer, 12 March" onChange={e => setRef(e.target.value)} /></Field><Button type="submit" kind="main" disabled={busy}>Send</Button></form>}</Sheet>
  </Page>
}
