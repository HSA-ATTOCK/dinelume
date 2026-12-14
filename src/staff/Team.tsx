import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ROLE_LABEL, type Role } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { Button, Field, Sheet, useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

interface U { id: string; name: string; email: string; role: Role }
const CAN: Record<string, string> = { owner: 'Everything', manager: 'Service, menu, stock, shifts and sales', waiter: 'Floor, kitchen, bookings, takeaway and gift cards', kitchen: 'Kitchen and stock', driver: 'Only their own deliveries' }
const NEW = { name: '', email: '', password: '', role: 'waiter' as Role }
export default function Team() {
  const { s } = useStaff(), [list, setList] = useState<U[]>([]), [f, setF] = useState<typeof NEW | null>(null), [gone, setGone] = useState<U | null>(null), { act, busy } = useAct()
  const load = useCallback(() => { api<U[]>('/staff/team').then(setList, () => {}) }, []); useEffect(load, [load])
  const save = async (e: FormEvent) => { e.preventDefault(); if (await act(() => api('/staff/team', f), 'Login created')) { setF(null); load() } }
  return <Page title="Team" actions={<Button kind="main" icon="plus" onClick={() => setF(NEW)}>Add a person</Button>}>
    <p className="dim">{list.length} {list.length === 1 ? 'login' : 'logins'}</p>
    <ul className="team">{list.map(u => <li key={u.id}><span className="grow"><b>{u.name}</b><small className="dim">{u.email.endsWith('@demo.invalid') ? 'Demo login' : u.email}</small></span><span><b>{ROLE_LABEL[u.role]}</b><small className="dim">{CAN[u.role]}</small></span>{u.role !== 'owner' && <Button small kind="ghost" onClick={() => setGone(u)}>Remove</Button>}</li>)}</ul>
    <Sheet open={!!f} onClose={() => setF(null)} title="Add a person">{f && <form className="fields" onSubmit={save}><Field label="Name"><input required maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label="Email they sign in with"><input type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="off" /></Field><Field label="First password" hint="At least 8 characters. They also get an email with a link to choose their own, if emails are on."><input type="text" required minLength={8} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="off" /></Field><Field label="Job" hint={CAN[f.role]}><select value={f.role} onChange={e => setF({ ...f, role: e.target.value as Role })}><option value="waiter">Waiter</option><option value="kitchen">Kitchen</option><option value="manager">Manager</option><option value="driver">Driver</option></select></Field><Button type="submit" kind="main" disabled={busy}>Create login</Button></form>}</Sheet>
    <Sheet open={!!gone} onClose={() => setGone(null)} title={`Remove ${gone?.name}?`}><div className="stack"><p>They are signed out straight away and cannot sign in again.</p><Button kind="danger" disabled={busy} onClick={async () => { if (await act(() => api(`/staff/team/${gone!.id}/delete`, {}), 'Login removed')) { setGone(null); load() } }}>Remove login</Button></div></Sheet>
  </Page>
}
