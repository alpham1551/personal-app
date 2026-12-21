import { vi } from 'vitest'
import { fakeSupabase } from '../test/supabaseChain'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})
void fakeSupabase

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const load = () => import('./energyItems')
const row = (over = {}) => ({ id: 'a1', title: 'Read 20 pages', label: 'Read', icon: 'book', deadline: '21:30', added_on: '2026-12-20', removed_on: null, ...over })

beforeEach(() => { vi.resetModules(); localStorage.clear(); setOnline(true) })
afterEach(() => fake.v?.reset())

test('before any load: the built-in 7', async () => {
  const { peekItems } = await load()
  expect(peekItems().map((d) => d.id)).toEqual(['shower', 'meditation', 'sunlight', 'parents', 'friend', 'recharge', 'workout'])
})

test('a save upserts one row and lands in the device copy', async () => {
  const { saveItem, peekItems } = await load()
  expect(await saveItem(row())).toBe('saved')
  const c = fake.v.calls.at(-1)
  expect(c.table).toBe('energy_item')
  expect(fake.v.op(c, 'upsert')).toEqual([row(), { onConflict: 'user_id,id' }])
  expect(peekItems().at(-1)).toMatchObject({ id: 'a1', title: 'Read 20 pages', from: '2026-12-20', until: null, auto: false })
})

test('offline: queued, shown at once, sent on flush', async () => {
  setOnline(false)
  const { saveItem, peekItems, flushItems, itemsPending } = await load()
  expect(await saveItem(row())).toBe('queued')
  expect(peekItems().some((d) => d.id === 'a1')).toBe(true)
  expect(fake.v.calls).toHaveLength(0)
  setOnline(true)
  expect(await flushItems()).toBe(1)
  expect(itemsPending()).toBe(false)
})

test('a change to a built-in item keeps its id; a server refusal is thrown word for word', async () => {
  const { saveItem, peekItems } = await load()
  await saveItem(row({ id: 'shower', title: 'Cold shower', label: 'Shower', icon: 'drop', deadline: '08:00', added_on: '2026-12-20' }))
  expect(peekItems().find((d) => d.id === 'shower')).toMatchObject({ title: 'Cold shower', deadline: '08:00', from: '2026-12-20' })
  fake.v.answer({ data: null, error: { message: 'new row violates check constraint "energy_item_label_check"' } })
  await expect(saveItem(row({ label: 'Readingxyz' }))).rejects.toThrow('energy_item_label_check')
})

test('listItems stores what the server has', async () => {
  fake.v.answer({ data: [row({ removed_on: '2026-12-22' })], error: null })
  const { listItems } = await load()
  const items = await listItems()
  expect(items.find((d) => d.id === 'a1')).toMatchObject({ until: '2026-12-22' })
})
