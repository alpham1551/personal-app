import { beforeEach, expect, test } from 'vitest'
import { EMPTY_SETTINGS, peekSettings, toSettings } from './settings'

beforeEach(() => localStorage.clear())

test('unset or invalid values read as null (neutral defaults apply)', () => {
  expect(toSettings(null)).toEqual(EMPTY_SETTINGS)
  expect(toSettings({ height_cm: 'tall', waist_goal_cm: 0, measure_start: '2000-1-3', city_rules: [{ match: '', city: 'X' }], private_suggested: [] }))
    .toEqual(EMPTY_SETTINGS)
})

test('made-up values are kept', () => {
  const s = toSettings({ height_cm: '170.5', measure_start: '2000-01-03', city_rules: [{ match: 'club', city: 'Testville' }], private_suggested: ['IBAN', ' '] })
  expect(s).toMatchObject({ height_cm: 170.5, measure_start: '2000-01-03', city_rules: [{ match: 'club', city: 'Testville' }], private_suggested: ['IBAN'] })
})

test('device copy: all unset before the first load', () => {
  expect(peekSettings()).toEqual(EMPTY_SETTINGS)
})

test('the waist pace: a real number and real dates, else unset', () => {
  expect(toSettings({ waist_pace_cm: '95.5', waist_pace_by: '2001-12-31' }))
    .toMatchObject({ waist_pace_cm: 95.5, waist_pace_by: '2001-12-31' })
  expect(toSettings({ waist_pace_cm: 'x', waist_pace_by: 'soon' })).toEqual(EMPTY_SETTINGS)
})
