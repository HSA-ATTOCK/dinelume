import { lazy, Suspense } from 'react'
import { Spinner } from '../lib/ui.tsx'
import type { HallProps } from './Hall3D.tsx'
const Hall3D = lazy(() => import('./Hall3D.tsx'))
export const Hall = (p: HallProps) => <Suspense fallback={<div className={`hall ${p.className ?? ''}`}><Spinner text="Lighting the room" /></div>}><Hall3D {...p} /></Suspense>
export type { HallProps, TableLook } from './Hall3D.tsx'
