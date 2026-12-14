import { useState } from 'react'
import type { PhotoDish, PhotoMenu } from '../../shared/types.ts'
import { digits, toMajor, toMinor } from '../../shared/money.ts'
import { api } from '../lib/api.ts'
import { Button, IconButton, shrinkPhoto, Spinner, useAct } from '../lib/ui.tsx'
import { useStaff } from './Staff.tsx'

type D = Omit<PhotoDish, 'price' | 'sizes'> & { price: string; sizes: { name: string; price: string }[] }
/** Turns photos of a paper menu into dishes. Nothing is saved until somebody has checked it. */
export function MenuPhoto({ onDone }: { onDone: () => void }) {
  const { s } = useStaff(), cur = s.restaurant.currency, step = 10 ** -digits(cur), { act, busy } = useAct(), [list, setList] = useState<{ name: string; dishes: D[] }[]>([]), [reading, setReading] = useState(''), M = (n: number | null) => (n === null ? '' : String(toMajor(n, cur)))
  const read = (files: File[]) => act(async () => {
    try {
      for (const [i, f] of files.entries()) {
        setReading(files.length > 1 ? `Reading photo ${i + 1} of ${files.length}` : 'Reading your menu')
        const m = await api<PhotoMenu>('/staff/menu-photo', { data: await shrinkPhoto(f, 2200) })
        setList(l => { const next = [...l]; for (const x of m.sections) { const dishes = x.dishes.map(d => ({ ...d, price: M(d.price), sizes: d.sizes.map(z => ({ name: z.name, price: M(z.price) })) })), at = next.findIndex(y => y.name.toLowerCase() === x.name.toLowerCase()); if (at < 0) next.push({ name: x.name, dishes }); else next[at] = { ...next[at], dishes: [...next[at].dishes, ...dishes] } } return next })
        if (!m.sections.length) throw new Error('We found no dishes on that photo. Try again closer, with more light.')
      }
    } finally { setReading('') }
  })
  const n = list.reduce((x, y) => x + y.dishes.length, 0), up = (i: number, k: number, f: Partial<D>) => setList(l => l.map((x, a) => a === i ? { ...x, dishes: x.dishes.map((d, b) => b === k ? { ...d, ...f } : d) } : x)), drop = (i: number, k: number) => setList(l => l.map((x, a) => a === i ? { ...x, dishes: x.dishes.filter((_, b) => b !== k) } : x).filter(x => x.dishes.length))
  const pick = (text: string, main: boolean) => <label className={`btn ${main ? 'btn-main' : 'btn-soft'} ${busy ? 'busy' : ''}`}><input type="file" accept="image/*" multiple className="sr" disabled={busy} onChange={e => { const x = [...e.target.files ?? []].slice(0, 10); e.target.value = ''; if (x.length) void read(x) }} />{text}</label>
  if (reading) return <div style={{ padding: '30px 0' }}><Spinner text={`${reading}. This can take a minute`} /></div>
  if (!n) return <div className="stack"><p>Take a photo of each page of your menu, or choose photos you already have. We read the sections, dishes, prices and sizes, and you check them before anything is saved.</p><p className="dim">Lay the menu flat in good light, and fill the photo with one page.</p>{pick('Choose photos', true)}</div>
  return <form className="stack" onSubmit={e => { e.preventDefault(); void act(() => api('/staff/menu-import', { sections: list.map(x => ({ name: x.name, dishes: x.dishes.map(d => ({ ...d, price: toMinor(+d.price || 0, cur), sizes: d.sizes.map(z => ({ name: z.name, price: toMinor(+z.price || 0, cur) })) })) })) }), 'Dishes added to your menu').then(ok => ok && onDone()) }}>
    <p>We found <b>{n}</b> {n === 1 ? 'dish' : 'dishes'}. Check the names and prices. You can add photos, allergens and stations later.</p>
    {list.map((x, i) => <section key={i} className="ph-sec"><input aria-label="Section name" required maxLength={30} value={x.name} onChange={e => setList(l => l.map((y, a) => a === i ? { ...y, name: e.target.value } : y))} />
      <ul>{x.dishes.map((d, k) => <li key={k}><div className="ph-name"><input aria-label="Dish name" required maxLength={60} value={d.name} onChange={e => up(i, k, { name: e.target.value })} />{d.description && <small className="dim">{d.description}</small>}</div>
        <div className="ph-price">{d.sizes.length ? d.sizes.map((z, j) => <label key={j}><span>{z.name}</span><input type="number" inputMode="decimal" required min={0} step={step} value={z.price} onChange={e => up(i, k, { sizes: d.sizes.map((y, a) => a === j ? { ...y, price: e.target.value } : y) })} /></label>) : <label><span className="sr">Price</span><input type="number" inputMode="decimal" required min={0} step={step} placeholder="Price" value={d.price} onChange={e => up(i, k, { price: e.target.value })} /></label>}</div>
        <button type="button" className="ph-veg" aria-pressed={d.veg} onClick={() => up(i, k, { veg: !d.veg })}>{d.veg ? 'Vegetarian' : 'With meat or fish'}</button><IconButton n="trash" label={`Leave out ${d.name}`} onClick={() => drop(i, k)} /></li>)}</ul></section>)}
    <div className="sheet-foot">{pick('Add another photo', false)}<Button type="submit" kind="main" className="grow" disabled={busy}>Add {n} {n === 1 ? 'dish' : 'dishes'}</Button></div>
  </form>
}
