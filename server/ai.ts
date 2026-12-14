import { z } from 'zod'
import { Fail, type Ctx } from './core.ts'

/** Why an answer did not come. Each caller turns this into words that fit its own page. */
export type AiTrouble = 'refused' | 'long' | 'unread' | 'slow' | 'setup' | 'busy'
export class AiFail extends Error { constructor(public why: AiTrouble, detail: string) { super(detail) } }
export interface Question<T extends z.ZodType = z.ZodType> {
  /** What it is for. Tests answer by this name. */
  name: 'menu' | 'waiter' | 'ask'
  system: string; turns: { who: 'user' | 'model'; text: string }[]; photo?: { type: string; data: string }
  answer: T; /** Room for the answer, thinking included. */ max: number; quick?: boolean
}
export type Ai = <T extends z.ZodType>(q: Question<T>) => Promise<z.infer<T>>

// The bigger one reads photos and sales figures. The small one answers guests, who are waiting at the table.
const MODEL = { full: 'gemini-3.8-flash', quick: 'gemini-3.5-flash-lite' }
/** Gemini writes "may be empty" as a list of types, and knows fewer words than full JSON Schema. */
export function schemaOf(t: z.ZodType) {
  const fix = (x: any): any => {
    if (Array.isArray(x)) return x.map(fix)
    if (!x || typeof x !== 'object') return x
    if (x.anyOf?.length === 2 && x.anyOf.some((y: any) => y.type === 'null')) { const { anyOf, ...rest } = x, one = fix(anyOf.find((y: any) => y.type !== 'null')); return { ...rest, ...one, type: [one.type, 'null'] } }
    return Object.fromEntries(Object.entries(x).filter(([k, v]) => k !== '$schema' && !(/^(min|max)imum$/.test(k) && Math.abs(v as number) >= Number.MAX_SAFE_INTEGER)).map(([k, v]) => [k, fix(v)]))
  }
  return fix(z.toJSONSchema(t, { io: 'input' }))
}

/** The key belongs to whoever runs the site. Without one, everything that needs AI stays hidden. */
export function openAi(env: NodeJS.ProcessEnv, ask: typeof fetch = fetch): Ai | null {
  const key = env.GEMINI_API_KEY?.trim(); if (!key) return null
  return async q => {
    const end = Date.now() + (q.quick ? 25_000 : 52_000)
    const payload = JSON.stringify({
      system_instruction: { parts: [{ text: q.system }] },
      contents: q.turns.map((t, i) => ({ role: t.who, parts: [...q.photo && i === q.turns.length - 1 ? [{ inline_data: { mime_type: q.photo.type, data: q.photo.data } }] : [], { text: t.text }] })),
      generationConfig: { maxOutputTokens: q.max, thinkingConfig: { thinkingLevel: 'low' }, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: schemaOf(q.answer) } } },
    })
    const once = async () => {
      let res: Response, j: any
      try {
        res = await ask(`https://generativelanguage.googleapis.com/v1beta/models/${q.quick ? MODEL.quick : MODEL.full}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: payload, signal: AbortSignal.timeout(Math.max(1000, end - Date.now())) })
        j = await res.json().catch(() => null)
      } catch (e) { throw new AiFail((e as Error).name === 'TimeoutError' ? 'slow' : 'busy', (e as Error).message) }
      if (!res.ok) throw new AiFail([400, 401, 402, 403, 404].includes(res.status) ? 'setup' : 'busy', `${res.status} ${j?.error?.status ?? ''} ${j?.error?.message ?? ''}`)
      const c = j?.candidates?.[0], why = j?.promptFeedback?.blockReason ?? c?.finishReason
      if (why === 'MAX_TOKENS') throw new AiFail('long', why)
      if (why !== 'STOP') throw new AiFail('refused', String(why))
      try { return q.answer.parse(JSON.parse((c.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join(''))) } catch (e) { throw new AiFail('unread', (e as Error).message) }
    }
    try { return await once() } catch (e) {
      // A busy moment often passes at once. Anything else would fail the same way again.
      if (!(e instanceof AiFail) || e.why !== 'busy' || end - Date.now() < 12_000) throw e
      await new Promise(r => setTimeout(r, 900))
      return await once()
    }
  }
}
/** Runs a question and says what went wrong in words for the page it came from. */
export async function tryAi<T>(what: string, f: () => Promise<T>, say: Partial<Record<AiTrouble, string>>, otherwise: string): Promise<T> {
  try { return await f() } catch (e) {
    if (e instanceof Fail) throw e
    console.error(`${what} did not work`, e instanceof Error ? `${e.name}: ${e.message.slice(0, 400)}` : e)
    throw new Fail(409, (e instanceof AiFail && say[e.why]) || otherwise)
  }
}

/** Every question costs the seller a little money, so each restaurant has a daily number. The demo is open to everybody and shares one small number. */
export const AI_MOST = { menu: 30, waiter: 300, ask: 40, demo: 100, visitor: 12 }
export async function countAi(c: Ctx, r: { id: string; demo: boolean }, kind: 'menu' | 'waiter' | 'ask', ip: string) {
  const check = async (key: string, max: number, say: string) => { try { await c.limit.check(key, max, 24 * 3600e3) } catch { throw new Fail(429, say) } }
  if (r.demo) { await check('ai-demo-ip:' + ip, AI_MOST.visitor, 'That was your last demo question for today.'); return check('ai-demo', AI_MOST.demo, 'The demo has no questions left today. Come back tomorrow.') }
  await check(`ai:${kind}:${r.id}`, AI_MOST[kind], 'There are no questions left for today. Come back tomorrow.')
}
