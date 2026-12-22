import { vi } from 'vitest'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const load = () => import('./workouts')
const TODAY = '2000-05-01'
// Made-up data.
const workout = {
  id: '00000000-0000-4000-8000-0000000000w1', day: TODAY, kind: 'routine' as const, routine_id: 'r1', name: 'Test routine',
  started_at: '2000-05-01T10:00:00.000Z', ended_at: null, body_kg: 99.9, notes: '', minutes: null, km: null, seconds: null, finished: false,
  exercises: [{ name: 'Pushups', sets: [{ kg: null, reps: 10, note: '', done: true }] }],
}
const routine = { id: 'r1', name: 'Test routine', notes: '', position: 0, archived: false, exercises: [{ name: 'Pushups', sets: 3 }] }

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setOnline(true)
})
afterEach(() => fake.v?.reset())

test('offline workout survives a reload and is sent once', async () => {
  setOnline(false)
  expect(await (await load()).saveWorkout(workout)).toBe('queued')
  vi.resetModules()
  setOnline(true)
  const { flushWorkouts } = await load()
  expect(await flushWorkouts()).toBe(1)
  expect(await flushWorkouts()).toBe(0)
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(ups).toHaveLength(1)
  expect(ups[0].table).toBe('workout')
  expect(fake.v.op(ups[0], 'upsert')![0]).toEqual(workout)
})

test('a queued workout shows in the list, marked not synced', async () => {
  setOnline(false)
  const m = await load()
  await m.saveWorkout(workout)
  fake.v.answer({ data: [], error: null })
  setOnline(true)
  const list = await m.listWorkouts(TODAY)
  expect(list).toEqual([{ ...workout, queued: true }])
})

test('the list reads the last 120 days and keeps a copy on the device', async () => {
  fake.v.answer({ data: [{ ...workout, body_kg: '99.9', finished: true }], error: null })
  const m = await load()
  const list = await m.listWorkouts(TODAY)
  expect(list[0].body_kg).toBe(99.9)
  expect(fake.v.op(fake.v.calls[0], 'gte')).toEqual(['day', '2000-01-02'])
  expect(m.peekWorkouts()).toHaveLength(1)
})

test('quick saves of one workout go out one at a time and the newest lands last', async () => {
  const m = await load()
  const p1 = m.saveWorkout({ ...workout, notes: 'a' })
  const p2 = m.saveWorkout({ ...workout, notes: 'b' })
  const p3 = m.saveWorkout({ ...workout, notes: 'c' })
  expect(await Promise.all([p1, p2, p3])).toEqual(['saved', 'saved', 'saved'])
  const sent = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert')).map((c: any) => fake.v.op(c, 'upsert')![0].notes)
  expect(sent).toEqual(['a', 'c']) // b was replaced by c while a was on its way
})

test('a delete hides the workout and sends one delete', async () => {
  fake.v.answer({ data: [workout], error: null })
  const m = await load()
  await m.listWorkouts(TODAY)
  setOnline(false)
  expect(await m.deleteWorkout(workout.id)).toBe('queued')
  expect(m.peekWorkouts()).toEqual([])
  setOnline(true)
  expect(await m.flushWorkouts()).toBe(1)
  const dels = fake.v.calls.filter((c: any) => fake.v.op(c, 'delete'))
  expect(fake.v.op(dels[0], 'eq')).toEqual(['id', workout.id])
})

test('routines: archived ones are hidden, order by position', async () => {
  fake.v.answer({ data: [{ ...routine, id: 'r2', name: 'B', position: 1 }, routine, { ...routine, id: 'r3', archived: true }], error: null })
  const m = await load()
  expect((await m.listRoutines()).map((r) => r.id)).toEqual(['r1', 'r2'])
  setOnline(false)
  await m.saveRoutine({ ...routine, id: 'r2', name: 'B', position: 1, archived: true })
  expect(m.peekRoutines()!.map((r) => r.id)).toEqual(['r1'])
})

test('a server refusal is reported word for word, not queued', async () => {
  fake.v.answer({ data: null, error: { code: '23514', message: 'new row violates check constraint "workout_body_kg_check"' } })
  const m = await load()
  await expect(m.saveWorkout({ ...workout, body_kg: 999 })).rejects.toThrow('workout_body_kg_check')
  expect(m.workoutsPending()).toBe(false)
})

test('a queued save being flushed and a new save of the same workout: the newest lands last', async () => {
  setOnline(false)
  const m = await load()
  await m.saveWorkout({ ...workout, notes: 'v1' })
  setOnline(true)
  const f = m.flushWorkouts()
  const s = m.saveWorkout({ ...workout, notes: 'v2' })
  await Promise.all([f, s])
  const sent = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert')).map((c: any) => fake.v.op(c, 'upsert')![0].notes)
  expect(sent.at(-1)).toBe('v2')
  expect(m.workoutsPending()).toBe(false)
})

test('a server fault or an expired sign-in queues the save instead of losing it', async () => {
  fake.v.answer({ data: null, error: { code: 'PGRST303', message: 'JWT expired' } })
  const m = await load()
  expect(await m.saveWorkout(workout)).toBe('queued')
  expect(m.workoutsPending()).toBe(true)
  expect(await m.flushWorkouts()).toBe(1)
})
