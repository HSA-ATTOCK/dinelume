import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Invoice } from '../../shared/types.ts'
import { digits, money, toMajor, toMinor } from '../../shared/money.ts'
import { api } from '../lib/api.ts'
import { Button, Field, Sheet, useAct } from '../lib/ui.tsx'
import { CURRENCIES } from './Account.tsx'
import { dayOf } from '../staff/BillingPage.tsx'

type I = Invoice & { rid: string; name: string }
interface B { how: string; link: string; invoices: I[] }
/** What restaurants owe the seller: agreed monthly prices turn into invoices by themselves. */
export function Invoices({ stamp }: { stamp: unknown }) {
  const [b, setB] = useState<B | null>(null), [f, setF] = useState<{ how: string; link: string } | null>(null), [gone, setGone] = useState<I | null>(null), { act, busy } = useAct()
  const load = useCallback(() => api<B>('/platform/billing').then(setB, () => {}), []); useEffect(() => { void load() }, [load, stamp])
  if (!b) return null
  const open = b.invoices.filter(i => !i.paid), paid = b.invoices.filter(i => i.paid), now = Date.now(), sums = [...open.reduce((m, i) => m.set(i.currency, (m.get(i.currency) ?? 0) + i.amount), new Map<string, number>())]
  const set = (i: I, a: 'paid' | 'unpaid' | 'delete', ok: string) => act(async () => { await api(`/platform/invoices/${i.id}/${a}`, {}); await load() }, ok)
  return <section className="stack mails"><div className="row between wrap"><h2>Invoices</h2><Button small onClick={() => setF({ how: b.how, link: b.link })}>How restaurants pay you</Button></div>
    {!b.how && !b.link && <p className="blocked" style={{ margin: 0 }}>Add your bank details or a payment link, so invoices say where the money should go.</p>}
    {open.length ? <><p>Waiting for <b>{sums.map(([c, n]) => money(n, c)).join(' and ')}</b>.</p><ul className="asks">{open.map(i => <li key={i.id}><div><h3>{i.name}, {money(i.amount, i.currency)}</h3><p className={i.due < now && !i.said ? 'mail-bad' : 'dim'}>Invoice {i.number}, {i.due < now ? 'was due' : 'due'} {dayOf(i.due)}</p>{i.said && <p className="ask-text">They say it is paid: {i.ref}</p>}</div><Button small kind="ghost" onClick={() => setGone(i)}>Delete</Button><Button small kind="main" icon="check" disabled={busy} onClick={() => set(i, 'paid', `${i.name} is marked as paid`)}>Paid</Button></li>)}</ul></> : <p className="dim">{b.invoices.length ? 'Every invoice is paid.' : 'Set a monthly price for an active restaurant, and its invoices are written and emailed by themselves.'}</p>}
    {paid.length > 0 && <details><summary>Paid: {paid.length}</summary><ul className="mail-list">{paid.map(i => <li key={i.id}><span><b>{i.name}, {money(i.amount, i.currency)}</b><small className="dim">Invoice {i.number}, paid {dayOf(i.paid!)}{i.ref && `, ${i.ref}`}</small></span><Button small kind="ghost" disabled={busy} onClick={() => set(i, 'unpaid', 'Back on your list')}>Not paid</Button></li>)}</ul></details>}
    <Sheet open={!!f} onClose={() => setF(null)} title="How restaurants pay you">{f && <form className="fields" onSubmit={async e => { e.preventDefault(); if (await act(async () => { await api('/platform/billing/how', f); await load() }, 'Saved')) setF(null) }}><p>This text goes on every invoice and reminder.</p><Field label="Bank details or other instructions"><textarea rows={6} maxLength={1000} value={f.how} onChange={e => setF({ ...f, how: e.target.value })} /></Field><Field label="Payment link" hint="Optional. Starts with https://"><input type="url" maxLength={400} value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></Field><Button type="submit" kind="main" disabled={busy}>Save</Button></form>}</Sheet>
    <Sheet open={!!gone} onClose={() => setGone(null)} title={`Delete invoice ${gone?.number}?`}><div className="stack"><p>{gone?.name} will not see it any more, and no reminder goes out. This cannot be undone.</p><Button kind="danger" disabled={busy} onClick={async () => { if (await set(gone!, 'delete', 'Invoice deleted')) setGone(null) }}>Delete invoice</Button></div></Sheet>
  </section>
}

/** The monthly price agreed with one restaurant. */
export function PriceSheet({ r, onDone }: { r: { id: string; name: string; status: string; currency: string; price: number; priceCur: string | null; billNext: number | null; trialEnds: number }; onDone: () => void }) {
  const day = (at: number) => { const d = new Date(at); if (d.getUTCDate() > 28) d.setUTCMonth(d.getUTCMonth() + 1, 1); return d.toISOString().slice(0, 10) }, [f, setF] = useState({ price: r.price ? String(toMajor(r.price, r.priceCur ?? r.currency)) : '', currency: r.priceCur ?? r.currency, first: day(r.billNext ?? Math.max(Date.now(), r.status === 'trial' ? r.trialEnds : 0)) }), { act, busy } = useAct()
  return <form className="fields" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (await act(() => api(`/platform/restaurants/${r.id}/price`, { price: toMinor(+f.price || 0, f.currency), currency: f.currency, first: Date.parse(f.first + 'T00:00Z') }), 'Price saved')) onDone() }}>
    <div className="fields two"><Field label="Price for one month" hint="0 means no invoices"><input type="number" inputMode="decimal" required min={0} step={10 ** -digits(f.currency)} value={f.price} onChange={e => setF({ ...f, price: e.target.value })} /></Field><Field label="Currency"><select value={f.currency} onChange={e => setF({ ...f, currency: e.target.value })}>{CURRENCIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field></div>
    <Field label="Next invoice on" hint="After that, one comes every month on the same day"><input type="date" required value={f.first} onChange={e => setF({ ...f, first: e.target.value })} /></Field>
    <p className="dim">{r.status === 'active' ? 'The owner gets each invoice by email, with a reminder before it is due and two more when it is late.' : 'Invoices start once you set this restaurant to Active.'} Nothing is switched off by itself when somebody does not pay. You decide that.</p><Button type="submit" kind="main" disabled={busy}>Save price</Button></form>
}
