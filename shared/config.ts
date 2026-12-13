// Change the product name, plans and prices here. Nothing else needs editing.
export const BRAND = 'DineLume'

export const PLANS = {
  starter: { name: 'Starter', price: 29, tables: 15, staff: 6, blurb: 'Cafés and small dining rooms' },
  pro: { name: 'Pro', price: 69, tables: 50, staff: 25, blurb: 'Busy restaurants with a full kitchen' },
  grand: { name: 'Grand', price: 149, tables: 300, staff: 200, blurb: 'Banquet halls and large floors' },
} as const
export const PLAN_CURRENCY = 'USD'
export const TRIAL_DAYS = 14
export type PlanId = keyof typeof PLANS
