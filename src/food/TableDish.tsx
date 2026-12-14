import { useEffect, useRef, useState } from 'react'
import { Icon } from '../lib/icons.tsx'
import { useLang } from '../lib/lang.tsx'
import { Spinner } from '../lib/ui.tsx'
import { openTable, type Table } from './table.ts'

const android = /Android/i.test(navigator.userAgent), quickLook = document.createElement('a').relList.supports?.('ar') ?? false
/** Android opens the file in Google's viewer. Where that is missing, the guest simply stays on this page. */
const scene = (file: string, name: string) => `intent://arvr.google.com/scene-viewer/1.1?file=${encodeURIComponent(file)}&mode=ar_preferred&resizable=false&title=${encodeURIComponent(name)}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(location.href)};end;`

/** A dish in 3D, to turn around here or to put on the real table through the phone's camera. */
export default function TableDish({ id, name }: { id: string; name: string }) {
  const { t: say } = useLang(), box = useRef<HTMLDivElement>(null), [state, set] = useState<'loading' | 'ready' | 'bad'>('loading'), [usdz, setUsdz] = useState<string | null>(null), file = `${location.origin}/ar/${id}.glb`
  useEffect(() => {
    let t: Table | null = null, gone = false, url = ''
    // A canvas cannot be used again once its picture is closed, so every opening gets a new one.
    const canvas = document.createElement('canvas'); box.current!.append(canvas)
    openTable(canvas, file).then(async x => {
      if (gone) return x.dispose()
      t = x; set('ready')
      // An iPhone needs its own kind of file. Made ahead, so the tap opens it at once.
      if (quickLook) { const b = await x.usdz().catch(() => null); if (b && !gone) { url = URL.createObjectURL(b); setUsdz(url) } }
    }, () => { if (!gone) set('bad') })
    return () => { gone = true; t?.dispose(); canvas.remove(); if (url) URL.revokeObjectURL(url) }
  }, [file])
  const inside = <><Icon n="cube" />{say('Put it on my table')}</>
  return <div className="t3d">
    <div className="t3d-view"><div ref={box} role="img" aria-label={name} />{state === 'loading' && <Spinner />}{state === 'bad' && <p>{say('This phone cannot show 3D pictures.')}</p>}</div>
    {android ? <a className="btn btn-main wide" href={scene(file, name)}>{inside}</a>
      : quickLook ? usdz ? <a className="btn btn-main wide t3d-apple" rel="ar" href={usdz + '#allowsContentScaling=0'}><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />{inside}</a> : state !== 'bad' && <span className="btn btn-main wide" aria-disabled="true">{inside}</span>
      : <p className="dim">{say('Open this page on your phone to see the dish on your own table.')}</p>}
    <small className="dim">{say('Turn it with your finger. This is a 3D picture, so your plate can look a little different.')}</small>
  </div>
}
