import { beforeEach, expect, test } from 'vitest'
import { EMPTY_SETTINGS, partnerLabel, peekSettings, toSettings } from './settings'

beforeEach(() => localStorage.clear())

test('unset or invalid values read as null (neutral defaults apply)', () => {
  expect(toSettings(null)).toEqual(EMPTY_SETTINGS)
  expect(toSettings({ height_cm: 'tall', waist_goal_cm: 0, measure_start: '2000-1-3', partner_list_label: '  ', city_rules: [{ match: '', city: 'X' }], private_suggested: [] }))
    .toEqual(EMPTY_SETTINGS)
})

test('made-up values are kept', () => {
  const s = toSettings({ height_cm: '170.5', measure_start: '2000-01-03', partner_list_label: 'Test Partner', city_rules: [{ match: 'club', city: 'Testville' }], private_suggested: ['IBAN', ' '] })
  expect(s).toMatchObject({ height_cm: 170.5, measure_start: '2000-01-03', partner_list_label: 'Test Partner', city_rules: [{ match: 'club', city: 'Testville' }], private_suggested: ['IBAN'] })
})

test('device copy: all unset before the first load; partner label falls back to Partner', () => {
  expect(peekSettings()).toEqual(EMPTY_SETTINGS)
  expect(partnerLabel()).toBe('Partner')
  localStorage.setItem('cache:settings', JSON.stringify({ partner_list_label: 'Test Partner' }))
  expect(partnerLabel()).toBe('Test Partner')
})

test('the waist pace: a real number and real dates, else unset', () => {
  expect(toSettings({ waist_pace_cm: '95.5', waist_pace_by: '2001-12-31', waist_pace_from: '2001-01-01' }))
    .toMatchObject({ waist_pace_cm: 95.5, waist_pace_by: '2001-12-31', waist_pace_from: '2001-01-01' })
  expect(toSettings({ waist_pace_cm: 'x', waist_pace_by: 'soon', waist_pace_from: 5 })).toEqual(EMPTY_SETTINGS)
})
