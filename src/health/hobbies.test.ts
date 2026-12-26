import { expect, test } from 'vitest'
import { DEFAULT_ITEMS, EMPTY_DAY, energyDay, mergeItems, withHobbies, type DayChecks } from './checks'
import { hobbiesOn, hobbyDay, type HobbyDef } from './hobbies'
import { bucharestTime } from './measure'
import { findPatterns } from './patterns'
import { addDaysIso } from './workouts'

const DAY = '2026-12-28'
const make = (n: number): HobbyDef[] => Array.from({ length: n }, (_, i) => ({ id: `h${i}`, title: `Hobby ${i}`, icon: 'star', added_on: '2026-12-26', removed_on: null }))
const ticked = (n: number): DayChecks => ({ ...EMPTY_DAY, ...Object.fromEntries(make(n).map((h) => [h.id, true])) }) as DayChecks

test('all = done, at least 40% = half, under 40% = not done', () => {
  const part = (done: number, of: number) => hobbyDay(ticked(done), DAY, make(of)).part
  expect([part(0, 2), part(1, 2), part(2, 2)]).toEqual([0, 0.5, 1])
  expect([part(1, 3), part(2, 3), part(3, 3)]).toEqual([0, 0.5, 1]) // 33% is under 40%
  expect([part(1, 5), part(2, 5), part(4, 5)]).toEqual([0, 0.5, 0.5]) // exactly 40% counts
  expect([part(0, 1), part(1, 1), part(0, 0)]).toEqual([0, 1, 0])
})

test('a hobby counts from the day it is added up to the day it is removed', () => {
  const hs = [{ ...make(1)[0], removed_on: '2026-12-28' }, { ...make(2)[1], added_on: '2026-12-27' }]
  expect(hobbiesOn(hs, '2026-12-25')).toEqual([])
  expect(hobbiesOn(hs, '2026-12-26').map((h) => h.id)).toEqual(['h0'])
  expect(hobbiesOn(hs, '2026-12-27').map((h) => h.id)).toEqual(['h0', 'h1'])
  expect(hobbiesOn(hs, '2026-12-28').map((h) => h.id)).toEqual(['h1'])
})

test('half done counts half in Life energy, stays open, and turns late after its time', () => {
  const defs = withHobbies(DEFAULT_ITEMS, make(2))
  const at = (t: string) => energyDay(ticked(1), DAY, bucharestTime(DAY, t), new Set([DAY]), defs)
  expect(at('08:00').share).toBeCloseTo(1.5 / 7)
  const item = (t: string) => at(t).items.find((i) => i.auto === 'hobbies')
  expect(item('08:00')).toMatchObject({ part: 0.5, state: 'calm', count: { done: 1, of: 2 } })
  expect(item('12:01')).toMatchObject({ part: 0.5, state: 'late' })
})

test('Hobbies can be renamed and removed, unlike Workout', () => {
  const row = { title: 'Fun', label: 'Fun', icon: 'star', deadline: '19:00', added_on: DAY, removed_on: DAY }
  const defs = mergeItems([{ id: 'recharge', ...row }, { id: 'workout', ...row }])
  expect(defs.find((d) => d.id === 'recharge')).toMatchObject({ title: 'Fun', auto: 'hobbies', until: DAY })
  expect(defs.find((d) => d.id === 'workout')!.until).toBeNull()
})

test('patterns compare days with every hobby done against the rest', () => {
  const all = Array.from({ length: 42 }, (_, i) => addDaysIso('2029-01-01', i))
  const hobbies = make(2)
  const days = Object.fromEntries(all.map((d, i) => [d, ticked(i % 3 === 0 ? 2 : 1)]))
  const totals = Object.fromEntries(all.map((d, i) => [d, (i % 3 === 0 ? 1800 : 2100) + ((i * 7) % 5) * 10]))
  const p = findPatterns({ totals, days, items: withHobbies(DEFAULT_ITEMS, hobbies), workoutDays: new Set(), budget: () => 2000, today: addDaysIso('2029-01-01', 42) })
  expect(p.found.map((f) => f.id)).toEqual(['recharge'])
})
