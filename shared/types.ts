import type { FloorPlan } from './floor.ts'

export type Role = 'platform' | 'owner' | 'manager' | 'waiter' | 'kitchen'
export type Tone = 'free' | 'booked' | 'ordering' | 'cooking' | 'eating' | 'help' | 'bill'
export type Method = 'cash' | 'card' | 'bank' | 'wallet'
export type CallKind = 'waiter' | 'water' | 'napkins' | 'bill'

export const TONE_LABEL: Record<Tone, string> = {
  free: 'Free', booked: 'Booked', ordering: 'Ordering', cooking: 'Cooking', eating: 'Eating', help: 'Needs help', bill: 'Wants bill',
}
export const TONE_COLOR: Record<Tone, string> = {
  free: '#8d7f8c', booked: '#7c8cff', ordering: '#f6ece6', cooking: '#ffb52e', eating: '#42dda0', help: '#ff4d4d', bill: '#ff7ad1',
}
export const METHOD_LABEL: Record<Method, string> = { cash: 'Cash', card: 'Card', bank: 'Bank transfer', wallet: 'Mobile wallet' }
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
}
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
export interface Bill { subtotal: number; service: number; tax: number; discount: number; total: number; paid: number; pending: number; remaining: number; tips: number }
export interface Visit {
  id: string; tableIds: string[]; guests: number; openedAt: number; discountPct: number
  diners: Diner[]; orders: Order[]; payments: Payment[]; bill: Bill; takeaway: Takeaway | null
}
/** An order to collect. It is a visit without a table, so the kitchen, bill, reports and rewards treat it like any other. */
export interface Takeaway { code: string; name: string; phone: string; pickupAt: number; asap: boolean }
export interface TakeawayPage { restaurant: PublicRestaurant; reason: string | null; menu: Menu; happy: HappyNow | null; refreshAt: number; now: number; asapAt: number | null; days: { date: string; times: string[] }[]; taxPct: number; reward: string | null }
export interface Pickup { restaurant: PublicRestaurant; name: string; number: number; status: 'sent' | 'cooking' | 'ready' | 'collected' | 'declined' | 'cancelled'; pickupAt: number; asap: boolean; startsAt: number | null; order: Order; bill: Bill; tz: string; now: number; tr: Record<string, Translations | undefined> }
export interface Member { phone: string; name: string; points: number; stamps: number; visits: number; spent: number; lastAt: number | null }
export interface Booking { id: string; code: string; tableId: string; name: string; phone: string; email: string | null; party: number; startsAt: number; endsAt: number; status: 'booked' | 'seated' | 'cancelled' | 'noshow'; note: string }
export interface TableState { id: string; tone: Tone; visitId: string | null; seated: number; since: number | null; nextBooking: Booking | null }

export interface StaffState {
  restaurant: Restaurant; plan: FloorPlan; tables: TableState[]; visits: Visit[]; calls: Call[]; bookings: Booking[]; queue: QueueEntry[]; happy: HappyNow | null; refreshAt: number; now: number; blocked: string | null
}
export interface PublicRestaurant { slug: string; name: string; tagline: string; color: string; currency: string; logo: string | null; address: string; phone: string; open: string; close: string; closedDays: number[]; closedDates: string[]; queueOn: boolean; takeawayOn: boolean; langs: Lang[]; /** Whether guests can leave an address and get emails. */ emails: boolean }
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
}
export interface Me { id: string; name: string; email: string; role: Role; restaurant: Restaurant | null }
