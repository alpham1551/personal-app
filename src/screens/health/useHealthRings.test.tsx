import { vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/preact'
import { EMPTY_DAY } from '../../health/checks'

const m = vi.hoisted(() => ({ day: null as any, weeks: [] as any[], hobbies: [] as any[], workouts: [] as any[] }))
vi.mock('../../data/checkins', () => ({ peekDay: () => m.day, getDay: async () => m.day, CHECKINS_CHANGED: 'checkins:changed' }))
vi.mock('../../data/measurements', () => ({ peekWeeks: () => m.weeks, listWeeks: async () => m.weeks, WEEKS_CHANGED: 'weeks:changed' }))
vi.mock('../../data/workouts', () => ({ peekWorkouts: () => m.workouts, listWorkouts: async () => m.workouts, WORKOUTS_CHANGED: 'workouts:changed' }))
vi.mock('../../data/hobbies', () => ({ peekHobbies: () => m.hobbies, listHobbies: async () => m.hobbies, HOBBIES_CHANGED: 'hobbies:changed' }))
vi.mock('../../data/energyItems', async () => {
  const { DEFAULT_ITEMS } = await import('../../health/checks')
  return { peekItems: () => DEFAULT_ITEMS, listItems: async () => DEFAULT_ITEMS, ENERGY_ITEMS_CHANGED: 'energy-items:changed' }
})
vi.mock('../../data/settings', async (orig) => {
  const real = await orig<typeof import('../../data/settings')>()
  const s = () => ({ ...real.peekSettings(), workouts_per_week: 3, measure_start: '2026-12-21' })
  return { ...real, peekSettings: s, loadSettings: async () => s() }
})
import { useHealthRings } from './useHealthRings'

// Made-up values. Thu 24.12.2026.
const now = new Date('2026-12-24T10:00:00+02:00')
const hobby = (id: string) => ({ id, title: id, icon: 'star', added_on: '2026-12-20', removed_on: null, created_at: id })

test('the circles show the day, the week and the hobbies, and move when a tick is made elsewhere on the screen', async () => {
  m.day = { ...EMPTY_DAY, h1: true }
  m.hobbies = [hobby('h1'), hobby('h2')]
  m.workouts = [{ id: 'w', day: '2026-12-24', kind: 'yoga', finished: true, exercises: [] }]
  const { result } = renderHook(() => useHealthRings(now))
  const subs = () => result.current.map((r) => r.sub)
  await waitFor(() => expect(subs()).toEqual(['21% done', '1 of 3', '1 of 2', '0 of 7']))
  m.day = { ...m.day, h2: true }
  act(() => { window.dispatchEvent(new Event('checkins:changed')) })
  await waitFor(() => expect(subs().slice(0, 3)).toEqual(['29% done', '1 of 3', '2 of 2']))
})

test('no hobbies yet says so; an unknown day shows …', async () => {
  m.day = null
  m.hobbies = []
  const { result } = renderHook(() => useHealthRings(now))
  expect(result.current.map((r) => r.sub)[0]).toBe('…')
  m.day = { ...EMPTY_DAY }
  act(() => { window.dispatchEvent(new Event('checkins:changed')) })
  await waitFor(() => expect(result.current[2].sub).toBe('none yet'))
})
