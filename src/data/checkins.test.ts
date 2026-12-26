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
const load = () => import('./checkins')
const DAY = '2000-01-03'

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setOnline(true)
})
afterEach(() => fake.v?.reset())

test('a tick sends only the check that changed', async () => {
  const { setCheck } = await load()
  expect(await setCheck(DAY, 'sunlight', true)).toBe('saved')
  const c = fake.v.calls.at(-1)
  expect(c.table).toBe('checkin_day')
  expect(fake.v.op(c, 'upsert')).toEqual([{ day: DAY, sunlight: true }, { onConflict: 'user_id,day' }])
})

test('two offline ticks of one day send only the last state', async () => {
  setOnline(false)
  const { setCheck, flushCheckins } = await load()
  await setCheck(DAY, 'sunlight', true)
  await setCheck(DAY, 'parents', true)
  setOnline(true)
  expect(await flushCheckins()).toBe(1)
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(ups).toHaveLength(1)
  expect(fake.v.op(ups[0], 'upsert')[0]).toEqual({ day: DAY, sunlight: true, parents: true })
})

test('getDay shows the queued state', async () => {
  setOnline(false)
  const m = await load()
  await m.setCheck(DAY, 'shower', true)
  setOnline(true)
  fake.v.answer({ data: null, error: null })
  expect(await m.getDay(DAY)).toMatchObject({ shower: true, sunlight: false })
})

test('getDay with no row is all false', async () => {
  fake.v.answer({ data: null, error: null })
  const { getDay } = await load()
  expect(await getDay(DAY)).toEqual({ movement: false, shower: false, meditation: false, sunlight: false, parents: false, friend: false, recharge: false })
})

test('setCheck server error is thrown verbatim and not queued', async () => {
  fake.v.answer({ data: null, error: { message: 'new row violates row-level security policy' } })
  const { setCheck } = await load()
  await expect(setCheck(DAY, 'friend', true)).rejects.toThrow(/^new row violates row-level security policy$/)
  expect(JSON.parse(localStorage.getItem('outbox:checkins') ?? '{}')).toEqual({})
})

test('listDays returns days keyed by date', async () => {
  fake.v.answer({ data: [{ day: DAY, movement: true, sunlight: false, parents: false, friend: false, recharge: true }], error: null })
  const { listDays } = await load()
  const r = await listDays(DAY, '2000-01-09')
  expect(r[DAY]).toMatchObject({ movement: true, recharge: true })
})

test('two quick ticks are both saved, in order', async () => {
  const { setCheck } = await load()
  const a = setCheck(DAY, 'sunlight', true)
  const b = setCheck(DAY, 'parents', true)
  await Promise.all([a, b])
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(ups.map((c: any) => fake.v.op(c, 'upsert')[0])).toEqual([{ day: DAY, sunlight: true }, { day: DAY, parents: true }])
})

test('a refused tick does not leak into the next save', async () => {
  fake.v.answer({ data: null, error: { message: 'refused' } })
  const { setCheck } = await load()
  await expect(setCheck(DAY, 'sunlight', true)).rejects.toThrow('refused')
  await setCheck(DAY, 'parents', true)
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(fake.v.op(ups.at(-1), 'upsert')[0]).toEqual({ day: DAY, parents: true })
})

// --- saved copy first ---

const ALL_FALSE = { movement: false, shower: false, meditation: false, sunlight: false, parents: false, friend: false, recharge: false }
const hold = () => { let release!: (v: unknown) => void; const answer = new Promise((r) => { release = r }); return { answer, release } }
const settle = () => new Promise((r) => setTimeout(r, 0))

test('peekDay is null before any load', async () => {
  expect((await load()).peekDay(DAY)).toBeNull()
})

test('peekDay returns the last loaded day', async () => {
  fake.v.answer({ data: { day: DAY, ...ALL_FALSE, recharge: true }, error: null })
  await (await load()).getDay(DAY)
  vi.resetModules() // the app is opened again
  expect((await load()).peekDay(DAY)).toEqual({ ...ALL_FALSE, recharge: true })
})

test('peekDay applies queued saves', async () => {
  setOnline(false)
  const m = await load()
  await m.setCheck(DAY, 'shower', true)
  expect(m.peekDay(DAY)).toEqual({ ...ALL_FALSE, shower: true })
})

test('an answer older than a save is dropped', async () => {
  const m = await load()
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.getDay(DAY)
  await m.setCheck(DAY, 'sunlight', true)
  h.release({ data: { day: DAY, ...ALL_FALSE }, error: null })
  expect((await reading).sunlight).toBe(true)
  expect(m.peekDay(DAY)!.sunlight).toBe(true)
})

test('a tick still on its way shows at once and survives an answer that lands meanwhile', async () => {
  const m = await load()
  fake.v.answer({ data: null, error: null })
  await m.getDay(DAY)
  const h = hold()
  fake.v.answer(h.answer) // the save waits for the server
  const saving = m.setCheck(DAY, 'sunlight', true)
  await settle()
  expect(m.peekDay(DAY)!.sunlight).toBe(true)
  fake.v.answer({ data: { day: DAY, ...ALL_FALSE }, error: null }) // the server has not seen the tick yet
  expect((await m.getDay(DAY)).sunlight).toBe(true)
  h.release({ data: null, error: null })
  await saving
  expect(m.peekDay(DAY)!.sunlight).toBe(true)
})

test('a refused tick does not stay in peekDay', async () => {
  const m = await load()
  fake.v.answer({ data: null, error: null })
  await m.getDay(DAY)
  fake.v.answer({ data: null, error: { message: 'refused' } })
  await expect(m.setCheck(DAY, 'sunlight', true)).rejects.toThrow('refused')
  expect(m.peekDay(DAY)!.sunlight).toBe(false)
})

test('listDays keeps a tick made while it was loading', async () => {
  const m = await load()
  fake.v.answer({ data: [{ day: DAY, ...ALL_FALSE }], error: null })
  await m.listDays(DAY, '2000-01-09')
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.listDays(DAY, '2000-01-09')
  await m.setCheck(DAY, 'sunlight', true)
  h.release({ data: [{ day: DAY, ...ALL_FALSE }], error: null })
  expect((await reading)[DAY].sunlight).toBe(true)
  expect(m.peekDay(DAY)!.sunlight).toBe(true)
})

test('a queued tick sent later is in the saved copy, and an answer from before it is dropped', async () => {
  fake.v.answer({ data: null, error: null })
  const m = await load()
  await m.getDay(DAY)
  setOnline(false)
  await m.setCheck(DAY, 'parents', true)
  setOnline(true)
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.getDay(DAY)
  expect(await m.flushCheckins()).toBe(1)
  h.release({ data: { day: DAY, ...ALL_FALSE }, error: null })
  expect((await reading).parents).toBe(true)
  expect(m.peekDay(DAY)!.parents).toBe(true)
})

test('a day not loaded yet starts empty once this device has loaded any day', async () => {
  fake.v.answer({ data: { day: DAY, ...ALL_FALSE, recharge: true }, error: null })
  const m = await load()
  await m.getDay(DAY)
  expect(m.peekDay('2000-01-04')).toEqual(ALL_FALSE)
})

const upserts = () => fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert')).map((c: any) => fake.v.op(c, 'upsert')[0])

test('a tick here does not undo a tick made on another device since this copy was loaded', async () => {
  const m = await load()
  fake.v.answer({ data: { day: DAY, ...ALL_FALSE }, error: null })
  await m.getDay(DAY) // 08:00: nothing ticked. At 12:00 Movement is ticked on the laptop; this copy does not know.
  fake.v.answer({ data: null, error: null })
  await m.setCheck(DAY, 'sunlight', true)
  expect(upserts()).toEqual([{ day: DAY, sunlight: true }]) // no "movement: false"
})

test('the first tick of a day not loaded here is sent at once, with no read first', async () => {
  const m = await load()
  await m.setCheck(DAY, 'sunlight', true)
  expect(fake.v.calls).toHaveLength(1)
  expect(upserts()).toEqual([{ day: DAY, sunlight: true }])
  expect(m.peekDay(DAY)).toEqual({ ...ALL_FALSE, sunlight: true })
})

test('an offline tick of a day not loaded here is sent later as that one check', async () => {
  setOnline(false)
  const m = await load()
  await m.setCheck(DAY, 'sunlight', true)
  setOnline(true)
  expect(await m.flushCheckins()).toBe(1)
  expect(upserts()).toEqual([{ day: DAY, sunlight: true }])
  expect(m.peekDay(DAY)).toEqual({ ...ALL_FALSE, sunlight: true })
})

test('a queued tick and a newer tick of the same check reach the server oldest first', async () => {
  setOnline(false)
  const m = await load()
  await m.setCheck(DAY, 'sunlight', true)
  setOnline(true)
  const flushing = m.flushCheckins()
  await m.setCheck(DAY, 'sunlight', false)
  await flushing
  expect(upserts()).toEqual([{ day: DAY, sunlight: true }, { day: DAY, sunlight: false }])
  expect(m.peekDay(DAY)!.sunlight).toBe(false)
  expect(JSON.parse(localStorage.getItem('outbox:checkins') ?? '{}')).toEqual({})
})

test('a newer tick that went out first is not followed by its older queued value', async () => {
  setOnline(false)
  const m = await load()
  await m.setCheck(DAY, 'sunlight', true)
  await m.setCheck(DAY, 'parents', true)
  setOnline(true)
  const ticking = m.setCheck(DAY, 'sunlight', false)
  await m.flushCheckins()
  await ticking
  expect(upserts()).toEqual([{ day: DAY, sunlight: false }, { day: DAY, parents: true }])
  expect(m.peekDay(DAY)).toEqual({ ...ALL_FALSE, parents: true })
})

test('a day queued by the previous version (all five checks) is still shown and sent', async () => {
  localStorage.setItem('outbox:checkins', JSON.stringify({ [DAY]: { day: DAY, ...ALL_FALSE, recharge: true } }))
  const m = await load()
  expect(m.peekDay(DAY)).toEqual({ ...ALL_FALSE, recharge: true })
  expect(await m.flushCheckins()).toBe(1)
  expect(upserts()).toEqual([{ day: DAY, ...ALL_FALSE, recharge: true }])
})

test('offline, the first tick of a day not loaded here is queued without reading', async () => {
  setOnline(false)
  const m = await load()
  expect(await m.setCheck(DAY, 'sunlight', true)).toBe('queued')
  expect(fake.v.calls).toHaveLength(0)
})

// 20.12: items the user adds are ticked in energy_tick (built-in checks stay columns of checkin_day).
const ADDED = '7f1c2a9e-0000-4000-8000-000000000001'

test('a tick of an added item goes to energy_tick, keyed by day and item', async () => {
  const { setCheck } = await load()
  expect(await setCheck(DAY, ADDED, true)).toBe('saved')
  const c = fake.v.calls.at(-1)
  expect(c.table).toBe('energy_tick')
  expect(fake.v.op(c, 'upsert')).toEqual([[{ day: DAY, item_id: ADDED, done: true }], { onConflict: 'user_id,day,item_id' }])
  expect(fake.v.calls.some((x: any) => x.table === 'checkin_day')).toBe(false)
})

test('getDay puts the ticks of added items onto the day', async () => {
  fake.v.answer({ data: { day: DAY, shower: true }, error: null })
  fake.v.answer({ data: [{ day: DAY, item_id: ADDED, done: true }], error: null })
  const { getDay } = await load()
  expect(await getDay(DAY)).toMatchObject({ shower: true, sunlight: false, [ADDED]: true })
})

test('an offline day with a built-in and an added tick sends both, each to its table', async () => {
  setOnline(false)
  const { setCheck, flushCheckins } = await load()
  await setCheck(DAY, 'sunlight', true)
  await setCheck(DAY, ADDED, true)
  setOnline(true)
  expect(await flushCheckins()).toBe(1)
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(ups.map((c: any) => c.table)).toEqual(['checkin_day', 'energy_tick'])
  expect(fake.v.op(ups[0], 'upsert')[0]).toEqual({ day: DAY, sunlight: true })
  expect(fake.v.op(ups[1], 'upsert')[0]).toEqual([{ day: DAY, item_id: ADDED, done: true }])
})

test('listDays merges added-item ticks into their days', async () => {
  fake.v.answer({ data: [{ day: DAY, friend: true }], error: null })
  fake.v.answer({ data: [{ day: DAY, item_id: ADDED, done: true }, { day: '2000-01-04', item_id: ADDED, done: false }], error: null })
  const { listDays } = await load()
  const days = await listDays(DAY, '2000-01-04')
  expect(days[DAY]).toMatchObject({ friend: true, [ADDED]: true })
  expect(days['2000-01-04']).toMatchObject({ friend: false, [ADDED]: false })
})

test('listDays reads added-item ticks page by page (Supabase answers at most 1000 rows)', async () => {
  const page = Array.from({ length: 1000 }, (_, i) => ({ day: DAY, item_id: `i${i}`, done: true }))
  fake.v.answer({ data: [], error: null })
  fake.v.answer({ data: page, error: null })
  fake.v.answer({ data: [{ day: DAY, item_id: 'last', done: true }], error: null })
  const { listDays } = await load()
  const days = await listDays(DAY, DAY)
  expect(days[DAY]).toMatchObject({ i0: true, i999: true, last: true })
  const ticks = fake.v.calls.filter((c: any) => c.table === 'energy_tick')
  expect(ticks.map((c: any) => fake.v.op(c, 'range'))).toEqual([[0, 999], [1000, 1999]])
})

test('26.12 a tick announces itself at once and again when the server has answered', async () => {
  const m = await load()
  const seen = vi.fn()
  window.addEventListener(m.CHECKINS_CHANGED, seen)
  const saving = m.setCheck(DAY, 'sunlight', true)
  expect(seen).toHaveBeenCalledTimes(1)
  await saving.catch(() => undefined)
  await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(2))
  window.removeEventListener(m.CHECKINS_CHANGED, seen)
})
