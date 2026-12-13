import { Designer } from '../hall/Designer.tsx'
import { api } from '../lib/api.ts'
import { useAct } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'
export default function HallPage() {
  const { s } = useStaff(), { act, busy } = useAct()
  return <Page title="Hall map" fill><Designer plan={s.plan} busy={busy} onSave={p => act(() => api('/staff/floor', p), 'Hall saved. Staff and guests see it now.')} /></Page>
}
