import { expect, test } from 'vitest'
import { waistPace, waistReadings, waistTrend } from './pace'
import { addDaysIso } from './workouts'

// Made-up values. The line: 110 cm on Sun 07.01.2001 to 100 cm on Sun 16.12.2001 (49 weeks).
const S = { waist_pace_cm: 100, waist_pace_by: '2001-12-16', waist_pace_from: '2001-01-07' }
const wk = (n: number, cm: number | null) => ({ week_start: addDaysIso('2001-01-01', 7 * n), waist_cm: cm })
const sunday = (n: number) => addDaysIso('2001-01-07', 7 * n)

test('nothing without a milestone, a date or a reading', () => {
  expect(waistPace([wk(0, 110)], { ...S, waist_pace_cm: null }, sunday(0))).toBeNull()
  expect(waistPace([wk(0, 110)], { ...S, waist_pace_by: null }, sunday(0))).toBeNull()
  expect(waistPace([wk(0, null)], S, sunday(0))).toBeNull()
})

test('a reading counts on its Sunday, or today while its week runs', () => {
  expect(waistReadings([wk(1, 109), wk(0, 110), wk(2, null)], '2001-01-10')).toEqual([{ day: '2001-01-07', cm: 110 }, { day: '2001-01-10', cm: 109 }])
})

test('behind, on and ahead of the line', () => {
  // Week 24.5 is the middle; at week 14 the line is at 110 − 10 × 14/49 = 107.1.
  const at = (cm: number) => waistPace([wk(0, 110), wk(14, cm)], S, sunday(14))!
  expect(at(108)).toMatchObject({ planned: 107.1, gap: 0.9, status: 'behind', step: 105 })
  expect(at(107.5).status).toBe('on')
  expect(at(106)).toMatchObject({ gap: -1.1, status: 'ahead' })
  expect(at(108).perWeek).toBeCloseTo(8 / 35, 5)
})

test('the line starts at the last reading on or before the start day; earlier ones are drawn', () => {
  const p = waistPace([wk(0, 120), wk(6, 112), wk(9, 111)], { ...S, waist_pace_from: sunday(7) }, sunday(9))!
  expect(p.start).toEqual({ day: sunday(6), cm: 112 })
  expect(p.readings).toHaveLength(3)
})

test('small steps are multiples of 5, never below the goal', () => {
  const step = (cm: number, goal = 100) => waistPace([wk(0, 128), wk(1, cm)], { ...S, waist_pace_cm: goal }, sunday(1))!.step
  expect(step(128)).toBe(125)
  expect(step(125)).toBe(120)
  expect(step(103, 102)).toBe(102)
  expect(step(100)).toBeNull()
})

test('reached, and the date passed without it', () => {
  expect(waistPace([wk(0, 110), wk(5, 99)], S, sunday(5))).toMatchObject({ status: 'reached', perWeek: null, arrival: null })
  expect(waistPace([wk(0, 110), wk(50, 104)], S, sunday(50))).toMatchObject({ status: 'over', perWeek: null })
})

test('arrival at the current speed: a day when falling, flat when not, unknown with too few readings', () => {
  const run = (cms: number[]) => waistPace(cms.map((c, i) => wk(i, c)), S, sunday(cms.length - 1))!
  // 0.5 cm a week: 108 → 100 takes 16 weeks from week 4.
  const day = run([110, 109.5, 109, 108.5, 108]).arrival!
  expect([sunday(20), addDaysIso(sunday(20), 1)]).toContain(day)
  expect(run([108, 108, 109, 109, 110]).arrival).toBe('flat')
  expect(run([110, 110, 110, 110, 110]).arrival).toBe('flat')
  expect(run([110, 109, 108]).arrival).toBeNull()
})

test('only the last 12 weeks set the speed', () => {
  const old = [130, 125, 120, 115].map((c, i) => wk(i, c))
  const recent = [20, 22, 24, 26].map((n) => wk(n, 112))
  expect(waistTrend(waistReadings([...old, ...recent], sunday(26)))).toBeCloseTo(0, 6)
})
