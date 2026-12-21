import { parseRoute } from './router'

test('parseRoute falls back to today', () => {
  expect(parseRoute('').route).toBe('today')
  expect(parseRoute('#/nope').route).toBe('today')
})

test('parseRoute reads known sections', () => {
  expect(parseRoute('#/lists').route).toBe('lists')
  expect(parseRoute('#/friends').route).toBe('friends')
  expect(parseRoute('#/friends/abc')).toEqual({ route: 'friends', tab: 'abc', params: {} })
  expect(parseRoute('#/home').route).toBe('today')
})

test('route with tab and params', () => {
  expect(parseRoute('#/health/measurements?month=2025-12')).toEqual({ route: 'health', tab: 'measurements', params: { month: '2025-12' } })
  expect(parseRoute('#/health/calories?day=2026-12-18&add=1')).toEqual({ route: 'health', tab: 'calories', params: { day: '2026-12-18', add: '1' } })
})

test('old #/health still works', () => {
  expect(parseRoute('#/health')).toEqual({ route: 'health', tab: undefined, params: {} })
  expect(parseRoute('#health')).toEqual({ route: 'health', tab: undefined, params: {} })
})
