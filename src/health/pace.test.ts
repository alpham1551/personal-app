import { expect, test } from 'vitest'
import { waistPace, waistReadings, waistTrend } from './pace'
import { addDaysIso } from './workouts'

// Made-up values.
const S = { waist_pace_cm: 100, waist_pace_by: '2001-12-16' }
const wk = (n: number, cm: number | null) => ({ week_start: addDaysIso('2001-01-01', 7 * n), waist_cm: cm })
const sunday = (n: number) => addDaysIso('2001-01-07', 7 * n)

test('nothing without a goal, a target day or a reading', () => {
  expect(waistPace([wk(0, 110)], { ...S, waist_pace_cm: null }, sunday(0))).toBeNull()
  expect(waistPace([wk(0, 110)], { ...S, waist_pace_by: null }, sunday(0))).toBeNull()
  expect(waistPace([wk(0, null)], S, sunday(0))).toBeNull()
})

test('a reading counts on its Sunday, or today while its week runs', () => {
  expect(waistReadings([wk(1, 109), wk(0, 110), wk(2, null)], '2001-01-10')).toEqual([{ day: '2001-01-07', cm: 110 }, { day: '2001-01-10', cm: 109 }])
})

test('the prediction follows the average from the first reading to the latest', () => {
  // 120 → 110 in 10 weeks = 1 cm a week, so 100 comes 10 weeks later.
  const p = waistPace([wk(0, 120), wk(4, 118), wk(10, 110)], S, sunday(10))!
  expect(p).toMatchObject({ hit: sunday(20), status: 'onTime', step: 105 })
  expect(p.average).toBeCloseTo(-1, 6)
  expect(p.daysLate).toBeLessThan(0)
  expect(p.readings).toHaveLength(3)
  expect(p.needed).toBeCloseTo(10 / 39, 5)
})

test('later than the target day is late, by that many days', () => {
  // 0.25 cm a week: 110 → 100 takes 40 weeks from week 40; the target is the Sunday of week 49.
  expect(waistPace([wk(0, 120), wk(40, 110)], S, sunday(40))).toMatchObject({ hit: sunday(80), status: 'late', daysLate: 31 * 7 })
})

test('a rise in the last 12 weeks shows next to an average that still falls', () => {
  const p = waistPace([wk(0, 130), wk(20, 105), wk(30, 106), wk(33, 108), wk(36, 109), wk(40, 111)], S, sunday(40))!
  expect(p.average).toBeLessThan(0)
  expect(p.recent).toBeGreaterThan(0)
  expect(p.status).toBe('late')
})

test('not falling, too early, reached', () => {
  expect(waistPace([wk(0, 110), wk(10, 112)], S, sunday(10))).toMatchObject({ hit: 'flat', status: 'flat', daysLate: null })
  // Ten years away is no prediction.
  expect(waistPace([wk(0, 120), wk(40, 119)], S, sunday(40))).toMatchObject({ hit: 'flat', status: 'flat' })
  expect(waistPace([wk(0, 110), wk(1, 108)], S, sunday(1))).toMatchObject({ hit: null, status: 'early', average: null })
  expect(waistPace([wk(0, 110), wk(5, 99)], S, sunday(5))).toMatchObject({ status: 'reached', hit: null, needed: null, step: null })
})

test('once the target day has passed nothing is "needed" for it', () => {
  expect(waistPace([wk(0, 120), wk(50, 104)], S, sunday(50))).toMatchObject({ needed: null, status: 'late' })
})

test('small steps are multiples of 5, never below the goal', () => {
  const step = (cm: number, goal = 100) => waistPace([wk(0, 118), wk(1, cm)], { ...S, waist_pace_cm: goal }, sunday(1))!.step
  expect([step(118), step(115), step(103, 102)]).toEqual([115, 110, 102])
})

test('only the last 12 weeks set the recent speed', () => {
  const old = [130, 125, 120, 115].map((c, i) => wk(i, c)), recent = [20, 22, 24, 26].map((n) => wk(n, 112))
  expect(waistTrend(waistReadings([...old, ...recent], sunday(26)))).toBeCloseTo(0, 6)
  expect(waistTrend(waistReadings([wk(0, 110), wk(1, 109)], sunday(1)))).toBeNull()
})
