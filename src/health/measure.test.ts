import { bodyFat, measureStart, weekDue, weekStatus, type Measures } from './measure'

const empty: Measures = {
  weight_kg: null, neck_cm: null, chest_cm: null, bicep_cm: null, waist_cm: null, hip_cm: null, thigh_cm: null,
}
// Made-up values.
const full: Measures = {
  weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: 100, hip_cm: 105, thigh_cm: 60,
}

// Made-up height.
const H = 170

test('bodyFat matches the Navy formula', () => {
  const expected = Math.round((495 / (1.0324 - 0.19077 * Math.log10(60) + 0.15456 * Math.log10(H)) - 450) * 100) / 100
  // By hand: log10(60)=1.77815, log10(170)=2.23045 → 495/1.03792 − 450 = 26.92
  expect(expected).toBe(26.92)
  expect(bodyFat(40, 100, H)).toBe(expected)
})

test('bodyFat empty when inputs are missing or waist <= neck', () => {
  expect(bodyFat(null, 100, H)).toBeNull()
  expect(bodyFat(40, null, H)).toBeNull()
  expect(bodyFat(50, 50, H)).toBeNull()
  expect(bodyFat(60, 50, H)).toBeNull()
})

test('bodyFat empty without a height', () => {
  expect(bodyFat(40, 100, null)).toBeNull()
  expect(bodyFat(40, 100, 0)).toBeNull()
  expect(bodyFat(40, 100, NaN)).toBeNull()
})

test('due at Sunday 23:59 Bucharest, summer and winter', () => {
  expect(weekDue('2026-12-14').toISOString()).toBe('2026-12-20T21:59:59.000Z')
  expect(weekDue('2026-07-13').toISOString()).toBe('2026-07-19T20:59:59.000Z')
})

test('due across the DST change (week of the last Sunday of March and October)', () => {
  // 2026-03-29 is the switch to summer time; 2026-10-25 back to winter.
  expect(weekDue('2026-03-23').toISOString()).toBe('2026-03-29T20:59:59.000Z')
  expect(weekDue('2026-10-19').toISOString()).toBe('2026-10-25T21:59:59.000Z')
})

describe('status', () => {
  const wk = '2026-12-14'
  test('all 7 filled → done', () => {
    expect(weekStatus(full, wk, new Date('2027-06-01T00:00:00Z'))).toBe('done')
  })
  test('nothing filled during the week → due', () => {
    expect(weekStatus(empty, wk, new Date('2026-12-19T12:00:00Z'))).toBe('due')
  })
  test('nothing filled after the week → late', () => {
    expect(weekStatus(empty, wk, new Date('2026-12-21T12:00:00Z'))).toBe('late')
  })
  test('3 filled for a past week → late', () => {
    const part = { ...empty, weight_kg: 100, neck_cm: 40, waist_cm: 100 }
    expect(weekStatus(part, '2026-11-30', new Date('2026-12-19T12:00:00Z'))).toBe('late')
  })
  test('edge: 21:59:58Z due, 22:00:00Z late', () => {
    expect(weekStatus(empty, wk, new Date('2026-12-20T21:59:58Z'))).toBe('due')
    expect(weekStatus(empty, wk, new Date('2026-12-20T22:00:00Z'))).toBe('late')
  })
})

describe('week numbers', () => {
  // Made-up start (a Tuesday): week 1 starts 6 days later, then every 7 days.
  const START = '2000-01-04'
  test('week 0 is the start, week 1 is 6 days later, then every 7 days', async () => {
    const { weekStartOf } = await import('./measure')
    expect(weekStartOf(0, START)).toBe('2000-01-04')
    expect(weekStartOf(1, START)).toBe('2000-01-10')
    expect(weekStartOf(54, START)).toBe('2001-01-15')
  })
  test('current week uses the Bucharest date', async () => {
    const { currentWeek } = await import('./measure')
    expect(currentWeek(new Date('2001-01-19T12:00:00Z'), START)).toBe(54)
    // Sunday 23:30 Bucharest is still week 54; Monday 00:30 Bucharest (22:30Z Sunday) is week 55.
    expect(currentWeek(new Date('2001-01-21T21:30:00Z'), START)).toBe(54)
    expect(currentWeek(new Date('2001-01-21T22:30:00Z'), START)).toBe(55)
    expect(currentWeek(new Date('2000-01-05T10:00:00Z'), START)).toBe(0)
  })
  test('start of week 0: the setting, else worked back from the lowest stored week, else this Monday', () => {
    const now = new Date('2001-01-19T12:00:00Z') // a Friday
    expect(measureStart(START, [{ week: 3, week_start: '1999-01-01' }], now)).toBe(START)
    expect(measureStart(null, [{ week: 5, week_start: '2000-02-07' }, { week: 2, week_start: '2000-01-17' }], now)).toBe(START)
    expect(measureStart(null, [{ week: 0, week_start: START }], now)).toBe(START)
    expect(measureStart(null, [], now)).toBe('2001-01-15')
    expect(measureStart(null, null, now)).toBe('2001-01-15')
  })
})
