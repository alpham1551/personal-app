import { hobbiesPart, itemsOn, type DayChecks, type EnergyDef } from './checks'

/** The findings look at the last 12 weeks, today left out (it is not over). */
export const PATTERN_DAYS = 84
/** Nothing is said before this many full days of meals. */
export const MIN_DAYS = 28
/** Each side of a comparison needs this many days; a weekday this many of its own. */
const MIN_SIDE = 5, MIN_WEEKDAY = 4
/** Smaller differences are not worth acting on. */
const MIN_KCAL = 100
/** How far beyond chance a difference must be (Welch's t), so a few odd days are not called a pattern. */
const MIN_T = 2
/** At most this many habits are shown. */
const MAX_FOUND = 3

export type Finding = { id: string; title: string; diff: number; with: number; without: number; days: number }
export type WeekdayFinding = { weekday: number; avg: number; others: number }
export type Patterns = { usable: number; ready: boolean; found: Finding[]; weekday: WeekdayFinding | null }

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const varOf = (v: number[]) => { const m = mean(v); return v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1) }

/** The difference of the two averages when it is big enough and unlikely to be chance; else null. */
export function clearDiff(a: number[], b: number[], minA: number, minB: number = minA): number | null {
  if (a.length < minA || b.length < minB) return null
  const d = mean(a) - mean(b)
  const se = Math.sqrt(varOf(a) / a.length + varOf(b) / b.length)
  return Math.abs(d) >= MIN_KCAL && Math.abs(d) >= MIN_T * se ? d : null
}

type Input = {
  /** kcal per day; days with no meals are missing. */
  totals: Record<string, number>
  days: Record<string, DayChecks>
  workoutDays: Set<string>
  items: EnergyDef[]
  /** The target that counted on a day. */
  budget: (day: string) => number
  today: string
}

/**
 * Calories on days with a habit against days without it, and the highest weekday.
 * Left out: today, days under half that day's budget (most likely half-logged), and for hand checks the days
 * with nothing ticked at all (not used that day, so "not done" would be a guess).
 */
export function findPatterns({ totals, days, workoutDays, items, budget, today }: Input): Patterns {
  const full = Object.keys(totals).filter((d) => d < today && totals[d] >= budget(d) / 2).sort()
  if (full.length < MIN_DAYS) return { usable: full.length, ready: false, found: [], weekday: null }

  const found: Finding[] = []
  for (const it of items) {
    if (it.until && it.until <= today) continue // removed: nothing to keep up any more
    const yes: number[] = [], no: number[] = []
    for (const d of full) {
      if (!itemsOn([it], d).length) continue
      const day = days[d]
      if (it.auto !== 'workout' && !(day && Object.values(day).some(Boolean))) continue
      const done = it.auto === 'workout' ? workoutDays.has(d) : it.auto === 'hobbies' ? hobbiesPart(it, day, d).part === 1 : day[it.id] === true
      ;(done ? yes : no).push(totals[d])
    }
    const diff = clearDiff(yes, no, MIN_SIDE)
    if (diff != null) found.push({ id: it.id, title: it.title, diff: Math.round(diff), with: Math.round(mean(yes)), without: Math.round(mean(no)), days: yes.length + no.length })
  }
  found.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))

  // Monday = 0. Only the highest weekday is named, and only when it clearly stands out.
  const wd = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7
  const by = Array.from({ length: 7 }, (_, k) => full.filter((d) => wd(d) === k).map((d) => totals[d]))
  let weekday: WeekdayFinding | null = null
  for (const [k, v] of by.entries()) {
    const rest = by.filter((_, i) => i !== k).flat()
    const diff = clearDiff(v, rest, MIN_WEEKDAY)
    if (diff != null && diff > 0 && (!weekday || mean(v) > weekday.avg)) weekday = { weekday: k, avg: Math.round(mean(v)), others: Math.round(mean(rest)) }
  }
  return { usable: full.length, ready: true, found: found.slice(0, MAX_FOUND), weekday }
}
