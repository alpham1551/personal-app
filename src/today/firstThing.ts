import { DEFAULT_ITEMS, energyDay, timedStatus, type AutoKind, type CheckId, type DayChecks, type EnergyDef, type EnergyId } from '../health/checks'
import { bucharestTime, isComplete, type Measures } from '../health/measure'

export type TodoKind = EnergyId
export type Todo = { kind: TodoKind; title: string; icon: string; due: Date | null; late: boolean; href: string; /** set on hand checks: the row can be ticked in place */ check?: CheckId; /** Hobbies started: practised, of how many */ count?: { done: number; of: number } }

export type TodoInput = { day: DayChecks; dayIso: string; now: Date; workoutDays: Set<string>; /** the user's Life energy items (default: the built-in 7) */ items?: EnergyDef[] }

/** Where an item that ticks itself is done. */
export const AUTO_HREF: Record<AutoKind, string> = { workout: '#/health/workouts', hobbies: '#/health/hobbies' }

/**
 * Today's list (F2/F3, 20.12; one plain list since 22.12): the open Life energy checks, late ones
 * first, then in the Life energy order (by time since 20.12: the user's items, earliest first). Workout and Hobbies have no tick box: they open their Health tab. The workout
 * is required, so its row shows EVERY day until a workout is logged, due at its time, even on a rest day
 * of the 2-day rule (Life energy's score still leaves rest days out).
 * Hobbies leaves this list from 40% practised (27.12); Life energy still counts that as half.
 * Calories, Lists and Measurements have their own cards below, in the ring order.
 */
export function todos(i: TodoInput): Todo[] {
  const e = energyDay(i.day, i.dayIso, i.now, i.workoutDays, i.items ?? DEFAULT_ITEMS)
  return e.items
    .map((it) => it.state === 'rest' ? { ...it, state: timedStatus(false, i.dayIso, it.deadline, i.now) } : it)
    .map((it, n) => ({ it, n }))
    .filter(({ it }) => it.state !== 'done' && !(it.auto === 'hobbies' && it.part > 0))
    .sort((a, b) => Number(b.it.state === 'late') - Number(a.it.state === 'late') || a.n - b.n)
    .map(({ it }) => ({
      kind: it.id, title: it.title, icon: it.icon, due: bucharestTime(i.dayIso, it.deadline), late: it.state === 'late',
      href: it.auto ? AUTO_HREF[it.auto] : '#/health/energy', ...(it.auto ? {} : { check: it.id as CheckId }),
      ...(it.count?.done ? { count: it.count } : {}),
    }))
}

/** Weekday in Bucharest, Monday = 0 … Sunday = 6. */
export function bucharestWeekday(now: Date): number {
  const wd = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', weekday: 'short' }).format(now)
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd)
}

/**
 * The Measurements card on Today (F2): only for the current week, only when it is not taken (all 7
 * typed values). Mon–Wed: none; Thu/Fri: dark; Sat/Sun: yellow. A past week is never shown.
 */
export function measurementsCard(current: Measures, now: Date): 'dark' | 'warn' | null {
  if (isComplete(current)) return null
  const wd = bucharestWeekday(now)
  return wd >= 5 ? 'warn' : wd >= 3 ? 'dark' : null
}
