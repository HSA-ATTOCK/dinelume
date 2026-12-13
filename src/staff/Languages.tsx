import { useEffect, useState } from 'react'
import { LANG_CODES, LANGS, type Lang, type Translations } from '../../shared/types.ts'
import { api } from '../lib/api.ts'
import { Button, Empty, Segments, Switch, useAct, useToast } from '../lib/ui.tsx'
import { Page, useStaff } from './Staff.tsx'

interface Words { name: string; description: string }
/** Some browsers can translate on the device, free and without sending the menu anywhere. */
interface DeviceTranslator { availability(o: object): Promise<string>; create(o: object): Promise<{ translate(s: string): Promise<string>; destroy?(): void }> }
const device = (globalThis as { Translator?: DeviceTranslator }).Translator

export default function Languages() {
  const { s, menu } = useStaff(), on = s.restaurant.settings.langs, { act, busy } = useAct(), toast = useToast()
  const [lang, setLang] = useState<Lang>(on[0] ?? 'ar'), [draft, setDraft] = useState<Record<string, Partial<Words>>>({}), [can, setCan] = useState(false), [doing, setDoing] = useState<string | null>(null)
  useEffect(() => { let live = true; setCan(false); device?.availability({ sourceLanguage: 'en', targetLanguage: lang }).then(a => { if (live) setCan(a !== 'unavailable') }, () => {}); return () => { live = false } }, [lang])
  const rows = menu.categories.flatMap(c => [{ id: c.id, cat: true, name: c.name, description: '', tr: c.tr }, ...menu.dishes.filter(d => d.categoryId === c.id).map(d => ({ id: d.id, cat: false, name: d.name, description: d.description, tr: d.tr }))])
  const key = (id: string, l = lang) => l + id, val = (r: { id: string; tr?: Translations }): Words => ({ name: draft[key(r.id)]?.name ?? r.tr?.[lang]?.name ?? '', description: draft[key(r.id)]?.description ?? r.tr?.[lang]?.description ?? '' })
  const put = (id: string, w: Partial<Words>) => setDraft(d => ({ ...d, [key(id)]: { ...d[key(id)], ...w } }))
  const changed = Object.keys(draft).some(k => k.startsWith(lang)), dishes = rows.filter(r => !r.cat), full = dishes.filter(r => val(r).name).length
  const save = () => act(async () => {
    const part = (cat: boolean) => Object.fromEntries(rows.filter(r => r.cat === cat && draft[key(r.id)]).map(r => [r.id, val(r)]))
    await api('/staff/translate', { lang, categories: part(true), dishes: part(false) })
    setDraft(d => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith(lang))))
  }, 'Translations saved')
  const fill = async () => {
    const todo = rows.filter(r => !val(r).name || (r.description && !val(r).description)), target = lang; if (!todo.length || !device) return
    setDoing('Getting ready. The first time can take a minute.')
    try {
      const tool = await device.create({ sourceLanguage: 'en', targetLanguage: target })
      for (const [i, r] of todo.entries()) {
        setDoing(`${i + 1} of ${todo.length}`); const w = val(r)
        const name = w.name || (await tool.translate(r.name)).slice(0, 80), description = w.description || (r.description ? (await tool.translate(r.description)).slice(0, 300) : '')
        setDraft(d => ({ ...d, [key(r.id, target)]: { name, description } }))
      }
      tool.destroy?.(); toast('Filled in. Read them, then save.')
    } catch { toast('This browser could not translate. Type the words yourself instead.', true) } finally { setDoing(null) }
  }
  return <Page title="Languages" actions={<Button kind="main" disabled={busy || !changed || !!doing} onClick={save}>Save translations</Button>}>
    <p className="dim l-lead">Guests choose their language on their phone. The buttons and messages for ordering and paying are already translated. Dish names come from here, and a dish you leave empty stays in its own language.</p>
    <Segments label="Language" value={lang} onChange={l => { if (!doing) setLang(l) }} options={LANG_CODES.map(l => [l, LANGS[l].name] as const)} />
    <div className="row wrap l-bar"><Switch on={on.includes(lang)} label={on.includes(lang) ? `Guests can choose ${LANGS[lang].name}` : `${LANGS[lang].name} is hidden`} onChange={v => void act(() => api('/staff/langs', { langs: v ? [...on, lang] : on.filter(l => l !== lang) }))} /><b className="grow">{full} of {dishes.length} dishes translated</b>{can && <Button icon="globe" disabled={!!doing} onClick={fill}>{doing ?? 'Fill the empty ones'}</Button>}</div>
    {!can && full < dishes.length && <p className="dim l-lead">This browser cannot translate {LANGS[lang].name} by itself, so type the words here. Chrome on a computer can fill in some languages for you.</p>}
    {rows.length ? <ul className="l-list">{rows.map(r => { const v = val(r), p = { lang, dir: LANGS[lang].rtl ? 'rtl' : 'ltr' }; return <li key={lang + r.id} className={r.cat ? 'l-cat' : ''}>
      <div><b>{r.name}</b>{r.description && <p className="dim">{r.description}</p>}</div>
      <div><input {...p} maxLength={80} aria-label={`${r.name} in ${LANGS[lang].name}`} placeholder={r.name} value={v.name} onChange={e => put(r.id, { name: e.target.value })} />{r.description && <textarea {...p} rows={2} maxLength={300} aria-label={`Description of ${r.name} in ${LANGS[lang].name}`} placeholder={r.description} value={v.description} onChange={e => put(r.id, { description: e.target.value })} />}</div>
    </li> })}</ul> : <Empty icon="book" title="Your menu is empty" text="Add dishes on the Menu page first, then translate them here." />}
  </Page>
}
