import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LANG_CODES, LANGS, type Lang, type Translations } from '../../shared/types.ts'
import { Icon } from './icons.tsx'
import { WORDS, type Word } from './words.ts'

type Code = Lang | 'en'
const KEY = 'lang', index = (l: Code) => LANG_CODES.indexOf(l as Lang)
/** Looks a text up by its English wording. Anything without a translation, such as a name, stays as it is. */
const look = (l: Code, s: string) => (l !== 'en' && Object.hasOwn(WORDS, s) ? WORDS[s as Word][index(l)] : s)
const fill = (s: string, v?: Record<string, string | number>) => v ? s.replace(/\{(\w+)\}/g, (m, k) => String(v[k] ?? m)) : s

interface Ctx { lang: Code; langs: Lang[]; set: (l: Code) => void; t: (k: Word, v?: Record<string, string | number>) => string; any: (s: string) => string; name: (x: { name: string; tr?: Translations }) => string; about: (x: { description: string; tr?: Translations }) => string }
const make = (lang: Code, langs: Lang[], set: (l: Code) => void): Ctx => ({
  lang, langs, set, t: (k, v) => fill(look(lang, k), v), any: s => look(lang, s),
  name: x => (lang !== 'en' && x.tr?.[lang]?.name) || x.name, about: x => (lang !== 'en' && x.tr?.[lang]?.description) || x.description,
})
const LangCtx = createContext<Ctx>(make('en', [], () => {}))
export const useLang = () => useContext(LangCtx)
/** Toasts live outside the guest pages, so they read the page's language from the document. */
export const say = (s: string) => look(document.documentElement.lang as Code, s)

const saved = () => { try { return localStorage.getItem(KEY) } catch { return null } }
/** Uses the language the guest picked, or else the phone's own language when the restaurant offers it. */
export function LangProvider({ langs, children }: { langs: Lang[]; children: ReactNode }) {
  const [pick, setPick] = useState(saved), want = pick ?? navigator.language.slice(0, 2), lang: Code = langs.includes(want as Lang) ? want as Lang : 'en'
  useEffect(() => {
    const d = document.documentElement; d.lang = lang; d.dir = lang !== 'en' && LANGS[lang].rtl ? 'rtl' : 'ltr'
    return () => { d.lang = 'en'; d.dir = 'ltr' }
  }, [lang])
  const v = useMemo(() => make(lang, langs, l => { try { localStorage.setItem(KEY, l) } catch { /* private mode */ } setPick(l) }), [lang, langs])
  return <LangCtx value={v}>{children}</LangCtx>
}
export function LangPick() {
  const { lang, langs, set, t } = useLang()
  if (!langs.length) return null
  return <label className="lang-pick"><Icon n="globe" size={19} /><span aria-hidden="true">{lang === 'en' ? 'EN' : LANGS[lang].own}</span><select aria-label={t('Language')} value={lang} onChange={e => set(e.target.value as Code)}><option value="en">English</option>{langs.map(l => <option key={l} value={l} lang={l}>{LANGS[l].own}</option>)}</select></label>
}
