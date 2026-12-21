import { addDays } from '../../ui/historyPeriod'

/** 21.12: meals can be added, changed or deleted for today and the 7 days before it (Mon 21 → back to Mon 14). */
export const EDIT_DAYS_BACK = 7

/** The oldest day that can still be changed. */
export const editFrom = (today: string) => addDays(today, -EDIT_DAYS_BACK)

/** True for today and the 7 days before it; false for older days and for days after today. */
export const canEdit = (day: string, today: string) => day >= editFrom(today) && day <= today

/** A day's colour: under or on the budget = blue (good), over = yellow (warn), no meals logged = none. */
export type DayState = 'good' | 'warn' | 'none'
export function dayState(kcal: number | undefined, budget: number): DayState {
  if (!kcal) return 'none'
  return kcal > budget ? 'warn' : 'good'
}
