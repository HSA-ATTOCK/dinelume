import type { FloorPlan } from './floor.ts'

export type Role = 'platform' | 'owner' | 'manager' | 'waiter' | 'kitchen' | 'driver'
export type Tone = 'free' | 'booked' | 'ordering' | 'cooking' | 'eating' | 'help' | 'bill'
export type Method = 'cash' | 'card' | 'bank' | 'wallet' | 'gift'
/** Ways to pay that bring in money now. A gift card was paid for when it was sold. */
export const MONEY_IN = ['cash', 'card', 'bank', 'wallet'] as const satisfies Method[]
export type CallKind = 'waiter' | 'water' | 'napkins' | 'bill'

export const TONE_LABEL: Record<Tone, string> = {
  free: 'Free', booked: 'Booked', ordering: 'Ordering', cooking: 'Cooking', eating: 'Eating', help: 'Needs help', bill: 'Wants bill',
}
export const TONE_COLOR: Record<Tone, string> = {
  free: '#8d7f8c', booked: '#7c8cff', ordering: '#f6ece6', cooking: '#ffb52e', eating: '#42dda0', help: '#ff4d4d', bill: '#ff7ad1',
}
export const METHOD_LABEL: Record<Method, string> = { cash: 'Cash', card: 'Card', bank: 'Bank transfer', wallet: 'Mobile wallet', gift: 'Gift card' }
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', manager: 'Manager', waiter: 'Waiter', kitchen: 'Kitchen', driver: 'Driver', platform: '' }
export const CALL_LABEL: Record<CallKind, string> = { waiter: 'Waiter', water: 'Water', napkins: 'Napkins', bill: 'Bill' }
export const DINER_COLORS = ['#ff6a3d', '#5b7cff', '#1fae7a', '#c65bd6', '#d99000', '#1b9fc4', '#e0487b', '#7a8b2e']

export interface Settings {
  taxPct: number; servicePct: number; open: string; close: string; tz: string
  wifiName: string; wifiPass: string; autoAccept: boolean; stations: string[]
  rewardThreshold: number; rewardDishId: string | null; bookingMinutes: number; address: string; phone: string
  /** Weekdays closed every week, 0 is Sunday, and single dates such as holidays. */
  closedDays: number[]; closedDates: string[]; queueOn: boolean; happy: Happy
  /** Phone orders to collect, and the fewest minutes between ordering and collecting. */
  takeawayOn: boolean; takeawayLead: number
  /** Languages guests can switch to besides the one the menu is written in. */
  langs: Lang[]
  /** Points for spending, or one stamp for each paid visit. */
  rewardMode: 'points' | 'visits'; rewardVisits: number
  /** Emails about new bookings and orders. An empty address means the owner's own. */
  alerts: boolean; alertEmail: string
  /** The day's sales by email, once the day is over. */
  summary: boolean
  /** Phone orders brought to the guest. Driving time comes on top of the kitchen's notice period. */
  deliveryOn: boolean; deliveryDrive: number; areas: Area[]
  /** Tips go to whoever took the payment, or are shared by everyone clocked in at that moment. */
  tips: 'taker' | 'shared'
  /** A discount for members in the week of their birthday. */
  birthdayOn: boolean; birthdayPct: number
  /** The link where guests review the restaurant on Google. */
  google: string
  /** An email to members who agreed to offers and have not been here for this many days, with a discount when they return. */
  winbackOn: boolean; winbackDays: number; winbackPct: number
  /** Guests can ask the AI waiter what to eat. It only shows when this site has a key for it. */
  waiterOn: boolean
}
/** A part of town the restaurant delivers to, with its price and the smallest order it accepts. */
export interface Area { name: string; fee: number; min: number }
export type Lang = 'ar' | 'ur' | 'hi' | 'fr' | 'es'
export const LANGS: Record<Lang, { name: string; own: string; rtl?: boolean }> = { ar: { name: 'Arabic', own: 'العربية', rtl: true }, ur: { name: 'Urdu', own: 'اردو', rtl: true }, hi: { name: 'Hindi', own: 'हिन्दी' }, fr: { name: 'French', own: 'Français' }, es: { name: 'Spanish', own: 'Español' } }
export const LANG_CODES = Object.keys(LANGS) as Lang[]
export type Translations = Partial<Record<Lang, { name?: string; description?: string }>>
/** A daily offer that changes prices by itself. No categories means the whole menu. */
export interface Happy { on: boolean; name: string; from: string; to: string; days: number[]; pct: number; categories: string[] }
export interface HappyNow { name: string; pct: number; categories: string[]; to: string }
export interface QueueEntry { id: string; name: string; phone: string; party: number; status: 'waiting' | 'called' | 'seated' | 'left'; createdAt: number; calledAt: number | null }
export interface Restaurant {
  id: string; slug: string; name: string; tagline: string; color: string; currency: string; logo: string | null
  /** New signups wait as "pending" until the seller approves or declines them. */
  status: 'pending' | 'declined' | 'trial' | 'active' | 'paused'; trialEnds: number; settings: Settings; demo: boolean
}
/** A restaurant that wants to talk about a price. */
export interface Enquiry { id: string; restaurant: string; name: string; contact: string; tables: number | null; message: string; created: number }
export interface Size { name: string; price: number }
export interface Art { kind: string; hue: number }
export interface Dish {
  id: string; categoryId: string; name: string; description: string; price: number; station: string; spice: number
  allergens: string[]; veg: boolean; sizes: Size[]; art: Art; photo: string | null; soldOut: boolean; prepMin: number
  dealDishId: string | null; dealPrice: number | null; popular: boolean; tr?: Translations
}
export interface Category { id: string; name: string; sort: number; tr?: Translations }
export interface Menu { categories: Category[]; dishes: Dish[] }

export interface Diner { id: string; name: string; color: string; score: number; answered: number }
export interface CartItem { id: string; dinerId: string; dishId: string; name: string; size: string | null; price: number; qty: number; note: string }
export interface OrderItem {
  id: string; dishId: string; name: string; size: string | null; price: number; qty: number; note: string
  station: string; status: 'new' | 'cooking' | 'ready' | 'served' | 'cancelled'; dinerId: string | null; readyAt: number | null
}
export interface Order {
  id: string; number: number; visitId: string; status: 'placed' | 'accepted' | 'declined'; createdAt: number
  acceptedAt: number | null; dueAt: number | null; items: OrderItem[]; tables: string[]
}
export interface Call { id: string; kind: CallKind; visitId: string; tableId: string; createdAt: number; assignedTo: string | null; assignedName: string | null; assignedAt: number | null }
export interface Payment { id: string; visitId: string; dinerId: string | null; amount: number; tip: number; method: Method; status: 'pending' | 'confirmed' | 'cancelled'; createdAt: number }
export interface Bill { /** The price of bringing it, after tax. */ fee: number; subtotal: number; service: number; tax: number; discount: number; total: number; paid: number; pending: number; remaining: number; tips: number }
export interface Visit {
  id: string; tableIds: string[]; guests: number; openedAt: number; discountPct: number
  diners: Diner[]; orders: Order[]; payments: Payment[]; bill: Bill; takeaway: Takeaway | null
  /** Somebody here has a birthday this week and has not had their discount yet. */
  birthday: { dinerId: string; name: string } | null
  /** Somebody here came back after our email and has not used their welcome back offer yet. */
  back: { dinerId: string; name: string } | null
}
/** An order to collect. It is a visit without a table, so the kitchen, bill, reports and rewards treat it like any other. */
export interface Takeaway { code: string; name: string; phone: string; pickupAt: number; asap: boolean; delivery: Delivery | null }
export interface Delivery { address: string; area: string; fee: number; driverId: string | null; driverName: string | null; goneAt: number | null }
export interface TakeawayPage { collect: boolean; /** Where it can be brought, and how much longer that takes. */ delivery: { areas: Area[]; drive: number; days: { date: string; times: string[] }[] } | null; restaurant: PublicRestaurant; reason: string | null; menu: Menu; happy: HappyNow | null; refreshAt: number; now: number; asapAt: number | null; days: { date: string; times: string[] }[]; taxPct: number; reward: string | null }
export interface Pickup { restaurant: PublicRestaurant; name: string; number: number; delivery: { address: string; driver: string | null } | null; status: 'sent' | 'cooking' | 'ready' | 'gone' | 'collected' | 'declined' | 'cancelled'; pickupAt: number; asap: boolean; startsAt: number | null; order: Order; bill: Bill; tz: string; now: number; tr: Record<string, Translations | undefined> }
export interface Member { phone: string; name: string; points: number; stamps: number; visits: number; spent: number; lastAt: number | null; email: string | null; birthday: string | null; /** Agreed to offers by email. */ news: boolean }
/** The page behind the code on the counter. */
export interface LoyaltyJoin { restaurant: PublicRestaurant; reason: string | null; mode: 'points' | 'visits'; need: number; dish: Dish | null }
/** A guest's own card, opened by its secret address. */
export interface LoyaltyCard {
  restaurant: PublicRestaurant; name: string; phone: string; mode: 'points' | 'visits'; have: number; need: number; dish: Dish | null; visits: number; lastAt: number | null
  email: boolean; news: boolean; welcome: { pct: number; until: number } | null; birthday: { pct: number; known: boolean; on: boolean } | null
}
/** What staff see after scanning a card. */
export interface Scanned { phone: string; name: string; have: number; visits: number; lastAt: number | null; stampedAt: number | null; card: string }
/** A dish the AI waiter picked, checked against the real menu. */
export interface WaiterPick { dishId: string; size: string | null; qty: number; why: string }
export interface WaiterSays { say: string; picks: WaiterPick[] }
export interface AskSays { say: string; points: string[]; chart: { title: string; unit: 'money' | 'count'; bars: { label: string; v: number }[] } | null }
/** What to expect on one coming day. */
export interface Forecast {
  day: string; closed: boolean; /** Null until there are enough past days to go by. */ guests: { n: number; low: number; high: number } | null; booked: { guests: number; tables: number }
  /** The same weekday before, newest first. */ past: { day: string; guests: number }[]
  hours: { hour: number; guests: number }[]; dishes: { name: string; qty: number; station: string }[]
  buy: { name: string; unit: Unit; need: number; have: number; buy: number; cost: number | null }[]; recipes: boolean
}
export interface Booking { id: string; code: string; tableId: string; name: string; phone: string; email: string | null; party: number; startsAt: number; endsAt: number; status: 'booked' | 'seated' | 'cancelled' | 'noshow'; note: string }
export interface TableState { id: string; tone: Tone; visitId: string | null; seated: number; since: number | null; nextBooking: Booking | null }

export interface StaffState {
  restaurant: Restaurant; plan: FloorPlan; tables: TableState[]; visits: Visit[]; calls: Call[]; bookings: Booking[]; queue: QueueEntry[]; happy: HappyNow | null; refreshAt: number; now: number; blocked: string | null
}
export interface PublicRestaurant { slug: string; name: string; tagline: string; color: string; currency: string; logo: string | null; address: string; phone: string; open: string; close: string; closedDays: number[]; closedDates: string[]; queueOn: boolean; takeawayOn: boolean; deliveryOn: boolean; google: string; langs: Lang[]; /** Whether guests can leave an address and get emails. */ emails: boolean; /** Whether the AI waiter can be asked. */ waiter: boolean }
/** What an owner writes for the restaurant's public website. */
export interface Site {
  on: boolean; food: boolean; theme: 'dark' | 'light'; headline: string; story: string; hero: string | null; photos: string[]; hoursNote: string
  email: string; whatsapp: string; instagram: string; facebook: string
}
export const EMPTY_SITE: Site = { on: false, food: true, theme: 'dark', headline: '', story: '', hero: null, photos: [], hoursNote: '', email: '', whatsapp: '', instagram: '', facebook: '' }
export type SiteDish = Pick<Dish, 'id' | 'categoryId' | 'name' | 'description' | 'price' | 'sizes' | 'spice' | 'veg' | 'allergens' | 'art' | 'photo' | 'popular' | 'tr'>
export interface SitePage { restaurant: PublicRestaurant; site: Site; plan: FloorPlan; categories: Category[]; dishes: SiteDish[]; happy: Happy | null; preview: boolean }
export interface GuestState {
  restaurant: PublicRestaurant; wifi: { name: string; pass: string } | null; tableLabel: string; me: Diner; open: boolean; visit: Visit
  cart: CartItem[]; calls: Call[]; reviewed: boolean; happy: HappyNow | null; refreshAt: number; now: number
  rewards: { mode: 'points' | 'visits'; threshold: number; dishName: string | null; points: number | null; phone: string | null; redeemable: boolean }
  /** The birthday offer. `on` while it can be used, `known` once this guest has told their birthday. */
  birthday: { pct: number; known: boolean; on: boolean } | null
}
export interface Me { id: string; name: string; email: string; role: Role; restaurant: Restaurant | null; branches: Branch[] }
export interface Branch { id: string; name: string; slug: string; status: Restaurant['status'] }

export type Unit = 'kg' | 'l' | 'piece'
/** Recipes use the small unit: 1 kg is 1000 g, and one piece is also kept as 1000. */
export const SMALL: Record<Unit, string> = { kg: 'g', l: 'ml', piece: 'pieces' }
export interface Stock { id: string; name: string; unit: Unit; have: number; low: number; cost: number | null; /** Used in the last 7 days. */ used: number }
export interface RecipeLine { sid: string; qty: number }
export interface Recipe { dishId: string; /** Keyed by size name, with '' for dishes without sizes. */ lines: Record<string, RecipeLine[]>; costs: Record<string, number> }
export interface ProfitRow { dishId: string; name: string; size: string | null; price: number; cost: number | null; qty: number; sales: number }

export interface Shift { id: string; uid: string; day: string; from: string; to: string; note: string }
export interface Person { id: string; name: string; role: Role }
export interface Clocked { id: string; uid: string; name: string; from: number; to: number | null }
export interface Hours { people: { uid: string; name: string; minutes: number; tips: number }[]; entries: Clocked[]; unshared: number }
export interface GiftCard { id: string; code: string; amount: number; rest: number; name: string; message: string; method: Method; created: number; expires: number | null; stopped: boolean }
export interface Invoice { id: string; number: number; amount: number; currency: string; from: number; to: number; due: number; created: number; said: number | null; ref: string; paid: number | null }
export interface Billing { price: number; currency: string; next: number | null; invoices: Invoice[]; how: string; link: string }
/** What a new owner still has to do. */
export interface SetupStep { key: string; done: boolean }
/** Dishes read from a photo of a paper menu, waiting for the owner to check them. */
export interface PhotoDish { name: string; description: string; price: number | null; sizes: Size[]; veg: boolean; spice: number; look: string }
export interface PhotoMenu { sections: { name: string; dishes: PhotoDish[] }[] }
