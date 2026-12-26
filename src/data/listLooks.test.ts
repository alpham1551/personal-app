import { beforeEach, expect, test, vi } from 'vitest'

// Made-up server row; `down` = no connection.
const srv = vi.hoisted(() => ({ row: {} as any, down: false, refuse: '', selects: [] as (() => void)[], hold: false }))
vi.mock('./supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        maybeSingle: async () => {
          if (srv.down) throw new TypeError('Failed to fetch')
          const data = structuredClone(srv.row)
          if (srv.hold) await new Promise<void>((r) => srv.selects.push(r))
          return { data, error: null }
        },
      }),
      upsert: async (p: any) => {
        if (srv.down) throw new TypeError('Failed to fetch')
        if (srv.refuse) return { error: { code: '23514', message: srv.refuse } }
        Object.assign(srv.row, structuredClone(p))
        return { error: null }
      },
    }),
  },
}))
import { flushSettings, loadSettings, peekSettings, saveListLook, saveWaistGoal, settingsPending } from './settings'

beforeEach(() => { localStorage.clear(); Object.assign(srv, { row: { calorie_budget: 1234 }, down: false, refuse: '', selects: [], hold: false }) })

test('a saved name shows at once and keeps the other lists and settings', async () => {
  srv.row.list_looks = { Task: { name: 'Other device', icon: 'sun' } }
  expect(await saveListLook('Groceries', { name: 'Test Shop', icon: 'wallet' })).toBe('saved')
  expect(srv.row).toEqual({ calorie_budget: 1234, list_looks: { Task: { name: 'Other device', icon: 'sun' }, Groceries: { name: 'Test Shop', icon: 'wallet' } } })
  expect(peekSettings().list_looks?.Groceries.name).toBe('Test Shop')
  expect((await loadSettings()).calorie_budget).toBe(1234)
})

test('offline: queued, shown, still shown after a failed load, sent later', async () => {
  srv.down = true
  expect(await saveListLook('Groceries', { name: 'Test Shop', icon: 'wallet' })).toBe('queued')
  expect(settingsPending()).toBe(true)
  expect((await loadSettings()).list_looks?.Groceries.name).toBe('Test Shop')
  srv.down = false
  expect((await loadSettings()).list_looks?.Groceries.name).toBe('Test Shop') // the server does not know it yet
  await flushSettings()
  expect(settingsPending()).toBe(false)
  expect(srv.row.list_looks.Groceries.name).toBe('Test Shop')
})

test('a load that started before the save cannot bring the old name back', async () => {
  srv.hold = true
  const load = loadSettings()
  srv.hold = false
  await saveListLook('Groceries', { name: 'Test Shop', icon: 'wallet' })
  srv.selects.forEach((r) => r())
  expect((await load).list_looks?.Groceries.name).toBe('Test Shop')
  expect(peekSettings().list_looks?.Groceries.name).toBe('Test Shop')
})

test('refused by the server: the reason is thrown and nothing changes', async () => {
  srv.refuse = 'violates check constraint'
  await expect(saveListLook('Groceries', { name: 'Test Shop', icon: 'wallet' })).rejects.toThrow('violates check constraint')
  expect(settingsPending()).toBe(false)
  expect(peekSettings().list_looks).toBeNull()
})

const GOAL = { waist_goal_cm: 100, waist_goal_low_cm: 95, waist_pace_cm: 110, waist_pace_by: '2001-06-30' }

test('the waist goal: saved without touching other settings; offline it is queued, shown and sent later', async () => {
  expect(await saveWaistGoal(GOAL)).toBe('saved')
  expect(srv.row).toEqual({ calorie_budget: 1234, ...GOAL })
  srv.down = true
  expect(await saveWaistGoal({ ...GOAL, waist_goal_low_cm: null, waist_pace_cm: 108 })).toBe('queued')
  expect(settingsPending()).toBe(true)
  expect(await loadSettings()).toMatchObject({ waist_goal_low_cm: null, waist_pace_cm: 108 })
  srv.down = false
  await flushSettings()
  expect(settingsPending()).toBe(false)
  expect(srv.row).toMatchObject({ waist_goal_low_cm: null, waist_pace_cm: 108 })
})

test('a load that started before the goal was saved cannot bring the old goal back', async () => {
  srv.row = { ...GOAL }
  srv.hold = true
  const load = loadSettings()
  srv.hold = false
  await saveWaistGoal({ ...GOAL, waist_goal_cm: 98 })
  srv.selects.forEach((r) => r())
  expect((await load).waist_goal_cm).toBe(98)
})
