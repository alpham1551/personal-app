import type { MealKind } from '../../data/meals'

export const kcal =(n: number) => Math.round(n).toLocaleString('en-US')

const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', hour12: false })
/** HH:MM on Bucharest wall clocks. */
export const hhmm = (d: Date) => timeFmt.format(d)

/**
 * The meal type a new meal starts with, from its HH:MM: Breakfast before 12:00, Lunch 12:00–16:59,
 * Dinner from 17:00. Only a default: the picker can still be changed. null for a time that is not HH:MM.
 */
export function kindForTime(t: string): MealKind | null {
  const m = /^([01]\d|2[0-3]):[0-5]\d$/.exec(t)
  if (!m) return null
  const h = Number(m[1])
  return h < 12 ? 'Breakfast' : h < 17 ? 'Lunch' : 'Dinner'
}

/** Fires after a meal is added, edited or deleted, so every calorie card reloads. */
export const MEALS_CHANGED = 'meals:changed'
