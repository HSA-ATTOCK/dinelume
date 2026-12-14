import { useEffect, useState } from 'react'
import type { Role } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { pushOff, pushOn, pushState, type Push } from '../lib/push.ts'
import { Button, Sheet, Spinner, useAct } from '../lib/ui.tsx'

const HALL = 'new orders, calls from tables, guests who want to pay, food that is ready and people in the queue', WHAT: Partial<Record<Role, string>> = { kitchen: 'every new ticket', driver: 'orders that are ready to deliver' }
/** Alerts on the lock screen of this phone, for whoever is signed in on it. */
export function Alerts({ open, onClose, role }: { open: boolean; onClose: () => void; role: Role }) {
  const [p, set] = useState<Push | null>(null), { act, busy } = useAct()
  useEffect(() => { if (open) void pushState().then(set, () => set('no')) }, [open])
  return <Sheet open={open} onClose={onClose} title="Alerts on this phone"><div className="stack">
    {!p ? <Spinner /> : p === 'home' ? <><p>An iPhone or iPad gives alerts only to apps on the home screen.</p><ol className="steps"><li>Open this page in Safari.</li><li>Tap Share, then Add to Home Screen.</li><li>Open DineLume from the home screen and sign in.</li><li>Come back here and turn alerts on.</li></ol></>
      : p === 'no' ? <p>This browser cannot show alerts. On a phone, Chrome works, and so does Safari once the app is on the home screen.</p>
      : p === 'blocked' ? <p>Alerts are blocked for this page. Open the browser's settings for this site, allow notifications, and come back here.</p>
      : <><p>Your phone buzzes for {WHAT[role] ?? HALL}, also while it is locked.{role !== 'owner' && role !== 'manager' && ' While others are clocked in and you are not, it stays quiet.'}</p>
        {p === 'on' ? <><Button kind="main" icon="bell" disabled={busy} onClick={() => act(() => api('/staff/push/test', {}), 'Lock your phone now. The alert comes in 5 seconds.')}>Send a test alert</Button><Button disabled={busy} onClick={() => act(async () => { await pushOff(); set('off') }, 'Alerts are off')}>Turn alerts off</Button></> : <Button kind="main" icon="bell" disabled={busy} onClick={() => act(async () => set(await pushOn()))}>Turn alerts on</Button>}</>}
  </div></Sheet>
}
