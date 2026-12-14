/** What a cook can say: "order 12 ready", "table 4 ready", "order 12 five more minutes", "read order 12". */
export type Said = { do: 'ready' | 'read'; n: number; table?: true } | { do: 'delay'; n: number; minutes: number; table?: true }
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')

/** Turns "one hundred and twelve" into 112, and leaves every other word as it is. */
function figures(words: string[]) {
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    const one = ONES.indexOf(words[i]), ten = TENS.indexOf(words[i])
    if (one < 0 && ten < 0) { out.push(words[i]); continue }
    const small = (k: number) => { const a = ONES.indexOf(words[k]), t = TENS.indexOf(words[k]), b = ONES.indexOf(words[k + 1]); return t >= 0 ? b > 0 && b < 10 ? { v: (t + 2) * 10 + b, k: k + 2 } : { v: (t + 2) * 10, k: k + 1 } : a >= 0 ? { v: a, k: k + 1 } : null }
    let { v, k } = small(i)!
    if (words[k] === 'hundred') { v *= 100; k++; const more = small(words[k] === 'and' ? k + 1 : k); if (more) { v += more.v; k = more.k } }
    out.push(String(v)); i = k - 1
  }
  return out
}
export function understand(heard: string): Said | null {
  const w = figures(heard.toLowerCase().replace(/#/g, ' order ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean)), has = (...l: string[]) => l.some(x => w.includes(x)), num = (x: string | undefined) => /^\d{1,5}$/.test(x ?? '')
  // A question is not an order.
  if (has('not', 'isn', 'isnt') || /^(is|are|when|will|what)$/.test(w[0] ?? '')) return null
  const at = w.findLastIndex((x, i) => ['order', 'ticket', 'number', 'table'].includes(x) && num(w[i + 1])), start = at >= 0 ? at + 1 : w.findIndex(num)
  if (start < 0) return null
  // "One twelve" is 112, and "one one two" too. A number right before "minutes" is the time.
  let n = w[start], i = start + 1
  while (num(w[i]) && n.length + w[i].length <= 4 && !['more', 'minute', 'minutes'].includes(w[i + 1])) n += w[i++]
  if (!+n) return null
  const to = w[at] === 'table' ? { n: +n, table: true as const } : { n: +n }
  if (has('minute', 'minutes', 'delay', 'late')) return { do: 'delay', ...to, minutes: Math.min(60, Math.max(1, +(w.slice(i).find(num) ?? w.slice(0, start).find(num) ?? 5))) }
  if (at >= 0 && has('read', 'repeat', 'again')) return { do: 'read', ...to }
  // Without the word "order", only a short sentence counts, so talk in the kitchen does not finish tickets.
  return has('ready', 'done', 'finished') && (at >= 0 || w.length <= 3) ? { do: 'ready', ...to } : null
}
