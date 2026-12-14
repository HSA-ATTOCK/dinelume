import { useState } from 'react'
import { useParams } from 'react-router'
import { api } from '../lib/api.ts'
import { Button, Problem, useAct, usePageTitle } from '../lib/ui.tsx'

/** Opened from the last line of a birthday email. It asks first, because mail programs open links by themselves. */
export default function Stop() {
  const { token } = useParams(), [done, setDone] = useState(false), { act, busy } = useAct()
  usePageTitle('Birthday emails')
  if (done) return <Problem title="You will get no more birthday emails" text="We removed your email address. Your rewards stay as they are." />
  return <Problem title="Stop the birthday emails?" text="We will remove your email address from this restaurant's list."><Button kind="main" disabled={busy} onClick={() => void act(() => api('/stop/' + token, {})).then(ok => ok && setDone(true))}>Stop the emails</Button></Problem>
}
