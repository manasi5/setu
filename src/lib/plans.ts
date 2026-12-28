/** Planned prices, in rupees a month before tax. Nothing is charged during the trial. Change them here only. */
export const PLANS = {
  basic: { name: 'Basic', price: 599, limit: 5, who: 'For a workshop with a few rejections a month' },
  premium: { name: 'Premium', price: 1499, limit: null, who: 'For regular rejections, or more than one person replying' },
} as const

type Cell = string | boolean
/** "Planned" means it is not built yet, and the page says so. */
export const COMPARE: [string, Cell, Cell][] = [
  ['Rejections a month', `Up to ${PLANS.basic.limit}`, 'No limit'],
  ['Operators you can ask', 'No limit', 'No limit'],
  ['Voice, photo and written answers', true, true],
  ['Questions in Hindi, Marathi and English', true, true],
  ['Investigation page', true, true],
  ['Reply as a Word file', true, true],
  ['Customer history and promises', true, true],
  ['Logins for your team', '1', 'Planned'],
  ['Reminders sent on WhatsApp by Setu', false, 'Planned'],
  ['Your customer’s own report format', false, 'Planned'],
]

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

/** What a workshop with this many rejections a month would pay, on the smallest plan that fits. */
export function estimate(rejections: number) {
  const plan = rejections <= PLANS.basic.limit ? PLANS.basic : PLANS.premium
  return { plan: plan.name, month: plan.price, year: plan.price * 12, each: Math.round(plan.price / Math.max(1, rejections)) }
}
