import { expect, test } from 'vitest'
import { DEFAULT_ITEMS, EMPTY_DAY, type DayChecks } from './checks'
import { clearDiff, findPatterns, MIN_DAYS } from './patterns'
import { addDaysIso } from './workouts'

// Made-up days from Mon 01.01.2029 on.
const FROM = '2029-01-01'
const N = 42
const all = Array.from({ length: N }, (_, i) => addDaysIso(FROM, i))
const today = addDaysIso(FROM, N)
const tick = (p: Partial<DayChecks>): DayChecks => ({ ...EMPTY_DAY, ...p } as DayChecks)
const wobble = (i: number) => ((i * 7) % 5) * 10 // 0..40 kcal, so the spread is not zero
const base = { items: DEFAULT_ITEMS, budget: () => 2000, today, workoutDays: new Set<string>(), days: {} as Record<string, DayChecks> }

test('says nothing before 28 full days; today and half-logged days do not count', () => {
  const totals: Record<string, number> = Object.fromEntries(all.slice(0, MIN_DAYS - 1).map((d) => [d, 1900]))
  totals[today] = 1900
  totals[all[30]] = 600 // under half the budget
  expect(findPatterns({ ...base, totals })).toEqual({ usable: MIN_DAYS - 1, ready: false, found: [], weekday: null })
})

test('a workout day effect is found, with both averages', () => {
  const wdays = new Set(all.filter((_, i) => i % 3 === 0))
  const totals = Object.fromEntries(all.map((d, i) => [d, (wdays.has(d) ? 1800 : 2100) + wobble(i)]))
  const p = findPatterns({ ...base, totals, workoutDays: wdays })
  expect(p.found).toHaveLength(1)
  expect(p.found[0]).toMatchObject({ id: 'workout', days: N })
  expect(p.found[0].diff).toBeGreaterThan(-320)
  expect(p.found[0].diff).toBeLessThan(-280)
  expect(p.weekday).toBeNull()
})

test('a day with nothing ticked says nothing about hand checks', () => {
  const totals = Object.fromEntries(all.map((d, i) => [d, (i % 2 ? 2300 : 1800) + wobble(i)]))
  // Meditation only on low days; the high days have no ticks at all.
  const days = Object.fromEntries(all.filter((_, i) => i % 2 === 0).map((d) => [d, tick({ meditation: true })]))
  expect(findPatterns({ ...base, totals, days }).found).toEqual([])
  // Once another check is ticked on the high days, they count as "without".
  for (const [i, d] of all.entries()) if (i % 2) days[d] = tick({ shower: true })
  expect(findPatterns({ ...base, totals, days }).found.map((f) => f.id).sort()).toEqual(['meditation', 'shower'])
})

test('a removed habit is left out', () => {
  const totals = Object.fromEntries(all.map((d, i) => [d, (i % 2 ? 2300 : 1800) + wobble(i)]))
  const days = Object.fromEntries(all.map((d, i) => [d, tick(i % 2 ? { shower: true } : { meditation: true })]))
  const items = DEFAULT_ITEMS.map((it) => it.id === 'shower' ? { ...it, until: all[40] } : it)
  expect(findPatterns({ ...base, totals, days, items }).found.map((f) => f.id)).toEqual(['meditation'])
})

test('the highest weekday is named only when it stands out', () => {
  const fri = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 5
  const totals = Object.fromEntries(all.map((d, i) => [d, (fri(d) ? 2400 : 2000) + wobble(i)]))
  expect(findPatterns({ ...base, totals }).weekday).toMatchObject({ weekday: 4 })
  expect(findPatterns({ ...base, totals: Object.fromEntries(all.map((d, i) => [d, 2000 + wobble(i)])) }).weekday).toBeNull()
})

test('clearDiff: too few days, too small, or too noisy = no finding', () => {
  expect(clearDiff([1800, 1800, 1800, 1800], [2200, 2200, 2200, 2200, 2200], 5)).toBeNull()
  expect(clearDiff([2000, 2010, 2000, 2010, 2000], [2050, 2060, 2050, 2060, 2050], 5)).toBeNull()
  expect(clearDiff([1000, 3000, 1000, 3000, 1800], [1200, 3300, 1500, 3000, 1500], 5)).toBeNull()
})
