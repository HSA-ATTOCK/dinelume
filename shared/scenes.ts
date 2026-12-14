import type { Dish } from './types.ts'

/** Which food animation belongs to a dish. A dish with no fitting animation gets none, because the wrong food is worse than no animation. */
export interface Scene { id: string; word: string }
const MEAT = /\b(chicken|murgh?|mutton|lamb|gosht|beef|keema|meat|pepperoni|salami|bacon|ham|turkey)\b/
const SEA = /\b(fish|prawns?|shrimps?|crab|tuna|salmon|squid|seafood|egg|anda)\b/
const BIRD = /\b(chicken|murgh?)\b/
const MEATLESS = /\b(veg|veggie|vegetable|paneer|mushroom|aloo|soya?)\b/

export function sceneFor(d: Pick<Dish, 'name' | 'description' | 'veg'>): Scene | null {
  const n = d.name.toLowerCase(), all = n + ' ' + d.description.toLowerCase()
  if (SEA.test(n)) return null
  const veg = MEAT.test(n) ? false : MEATLESS.test(n) || d.veg
  if (/\bbir[iy]+ani\b/.test(n)) return { id: veg ? 'biryaniVeg' : BIRD.test(all) ? 'biryani' : 'biryaniMeat', word: 'Biryani' }
  if (/\b(pizza|margh?erita)\b/.test(n)) return { id: /margh?erita/.test(n) ? 'pizzaPlain' : veg ? 'pizzaVeg' : /pepperoni|salami/.test(all) ? 'pizza' : BIRD.test(all) ? 'pizzaChicken' : 'pizzaPlain', word: 'Pizza' }
  if (/\bburger\b/.test(n)) return { id: veg || BIRD.test(all) ? 'burgerGold' : 'burger', word: 'Burger' }
  if (/\bgulab ?jamuns?\b/.test(n)) return { id: 'jamun', word: 'Jamun' }
  if (/\b(naan|nan)\b/.test(n) && !/\b(keema|pizza|platter|basket)\b/.test(n)) return { id: /garlic/.test(n) ? 'naan' : 'naanPlain', word: 'Naan' }
  if (/\bmango\b/.test(n) && /\b(lassi|shake|milkshake|smoothie)\b/.test(n)) return { id: 'lassi', word: n.includes('lassi') ? 'Lassi' : 'Mango' }
  if (/\bstrawberry\b/.test(n) && /\b(lassi|shake|milkshake|smoothie)\b/.test(n)) return { id: 'shake', word: n.includes('lassi') ? 'Lassi' : 'Shake' }
  if (/\blassi\b/.test(n) && /^(sweet |salted |salty |plain |punjabi |classic )*lassi$/.test(n.trim())) return { id: 'lassiPlain', word: 'Lassi' }
  if (!veg && /\bsee?kh\b/.test(n)) return { id: 'kebab', word: 'Seekh' }
  if (/\bpaneer\b/.test(n) && /\b(makhani|butter|masala|shahi|lababdar|karahi|kadai)\b/.test(n) && !/\b(dosa|roll|naan|tikka$)\b/.test(n)) return { id: 'makhani', word: n.includes('makhani') ? 'Makhani' : 'Paneer' }
  if (BIRD.test(n) && /\b(makhani|butter|masala|curry|korma|karahi|kadai|handi)\b/.test(n) && !/\b(dosa|roll|fry|wings)\b/.test(n)) return { id: 'curryChicken', word: n.includes('makhani') ? 'Makhani' : /kar?ahi/.test(n) ? 'Karahi' : 'Chicken' }
  return null
}

/** The dishes that open a restaurant's website: favourites first, each kind of food once, in menu order. */
export function showOf<D extends Pick<Dish, 'name' | 'description' | 'veg' | 'popular'>>(dishes: D[], most = 6): { dish: D; scene: Scene }[] {
  const seen = new Set<string>(), kind = (s: Scene) => s.id.replace(/[A-Z].*/, '')
  const found = dishes.map((dish, at) => ({ dish, at, scene: sceneFor(dish) })).filter((x): x is { dish: D; at: number; scene: Scene } => !!x.scene)
  return found.sort((a, b) => +b.dish.popular - +a.dish.popular || a.at - b.at).filter(x => !seen.has(kind(x.scene)) && !!seen.add(kind(x.scene))).slice(0, most).sort((a, b) => a.at - b.at).map(({ dish, scene }) => ({ dish, scene }))
}
