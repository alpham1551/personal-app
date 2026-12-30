import { vi } from 'vitest'
import { DEFAULTS } from './settings'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const load = () => import('./meals')
const DAY = '2000-01-03'
// Made-up meal.
const meal = { id: '00000000-0000-4000-8000-0000000000aa', day: DAY, eaten_at: '2000-01-03T10:00:00.000Z', name: 'Test oats', kcal: 400, kind: null }

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setOnline(true)
  // The made-up meals are on 3 Jan 2000: "now" is that day, inside the 7-day edit window.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2000-01-03T12:00:00Z'))
})
afterEach(() => { fake.v?.reset(); vi.useRealTimers() })

test('offline meal survives reload, sends once (client id)', async () => {
  setOnline(false)
  expect(await (await load()).saveMeal(meal)).toBe('queued')
  vi.resetModules()
  setOnline(true)
  const { flushMeals } = await load()
  expect(await flushMeals()).toBe(1)
  expect(await flushMeals()).toBe(0)
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(ups).toHaveLength(1)
  expect(fake.v.op(ups[0], 'upsert')).toEqual([
    { id: meal.id, day: DAY, eaten_at: meal.eaten_at, name: 'Test oats', kcal: 400, kind: null }, { onConflict: 'id' },
  ])
})

test('queued add is shown in listMeals', async () => {
  setOnline(false)
  const m = await load()
  await m.saveMeal(meal)
  fake.v.answer({ data: [], error: null })
  setOnline(true)
  const list = await m.listMeals(DAY)
  expect(list).toEqual([{ ...meal, queued: true }])
})

test('queued delete hides the meal and sends one delete', async () => {
  fake.v.answer({ data: [meal], error: null })
  const m = await load()
  expect(await m.listMeals(DAY)).toHaveLength(1)
  setOnline(false)
  expect(await m.deleteMeal(meal.id)).toBe('queued')
  fake.v.answer({ data: [meal], error: null })
  setOnline(true)
  expect(await m.listMeals(DAY)).toHaveLength(0)
  expect(await m.flushMeals()).toBe(1)
  const dels = fake.v.calls.filter((c: any) => fake.v.op(c, 'delete'))
  expect(dels).toHaveLength(1)
  expect(fake.v.op(dels[0], 'eq')).toEqual(['id', meal.id])
})

test('server error message is returned verbatim', async () => {
  fake.v.answer({ data: null, error: { message: 'new row for relation "meal" violates check constraint "meal_kcal_check"' } })
  const { saveMeal } = await load()
  await expect(saveMeal({ ...meal, kcal: -1 })).rejects.toThrow(/^new row for relation "meal" violates check constraint "meal_kcal_check"$/)
})

test('budget falls back to the neutral default without a settings row', async () => {
  fake.v.answer({ data: null, error: null })
  const { getBudget } = await load()
  expect(await getBudget()).toEqual({ base: DEFAULTS.calorie_budget, changes: [] })
})

test('budget reads settings.calorie_budget', async () => {
  fake.v.answer({ data: { calorie_budget: 1900 }, error: null })
  const { getBudget } = await load()
  expect(await getBudget()).toEqual({ base: 1900, changes: [] })
})

test('dayTotals sums kcal per day', async () => {
  fake.v.answer({ data: [{ day: DAY, kcal: 400 }, { day: DAY, kcal: 600 }, { day: '2000-01-04', kcal: 100 }], error: null })
  const { dayTotals } = await load()
  expect(await dayTotals(DAY, '2000-01-09')).toEqual({ [DAY]: 1000, '2000-01-04': 100 })
})

test('listMeals is oldest first', async () => {
  fake.v.answer({ data: [meal], error: null })
  const { listMeals } = await load()
  await listMeals(DAY)
  expect(fake.v.op(fake.v.calls.at(-1), 'order')).toEqual(['eaten_at', { ascending: true }])
})

// --- saved copy first ---

const other = { ...meal, id: '00000000-0000-4000-8000-0000000000bb', eaten_at: '2000-01-03T08:00:00.000Z', name: 'Test eggs', kcal: 150 }
const hold = () => { let release!: (v: unknown) => void; const answer = new Promise((r) => { release = r }); return { answer, release } }

test('peekMeals is null before any load', async () => {
  expect((await load()).peekMeals(DAY)).toBeNull()
})

test('peekMeals returns the last loaded meals', async () => {
  fake.v.answer({ data: [meal], error: null })
  await (await load()).listMeals(DAY)
  vi.resetModules() // the app is opened again
  expect((await load()).peekMeals(DAY)).toEqual([meal])
})

test('peekMeals applies queued saves', async () => {
  fake.v.answer({ data: [], error: null })
  const m = await load()
  await m.listMeals(DAY)
  setOnline(false)
  await m.saveMeal(meal)
  expect(m.peekMeals(DAY)).toEqual([{ ...meal, queued: true }])
})

test('a saved meal is in peekMeals without a reload', async () => {
  fake.v.answer({ data: [other], error: null })
  const m = await load()
  await m.listMeals(DAY)
  await m.saveMeal(meal)
  expect(m.peekMeals(DAY)).toEqual([other, meal])
})

test('an answer older than a saved meal is dropped', async () => {
  fake.v.answer({ data: [], error: null })
  const m = await load()
  await m.listMeals(DAY)
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.listMeals(DAY)
  await m.saveMeal(meal)
  h.release({ data: [], error: null })
  expect(await reading).toEqual([meal])
  expect(m.peekMeals(DAY)).toEqual([meal])
})

test('a deleted meal does not come back from an older answer', async () => {
  fake.v.answer({ data: [meal], error: null })
  const m = await load()
  await m.listMeals(DAY)
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.listMeals(DAY)
  await m.deleteMeal(meal.id)
  h.release({ data: [meal], error: null })
  expect(await reading).toEqual([])
  expect(m.peekMeals(DAY)).toEqual([])
})

test('first load of a day: an answer older than a save is asked for again', async () => {
  const m = await load()
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.listMeals(DAY)
  await m.saveMeal(meal)
  fake.v.answer({ data: [other, meal], error: null })
  h.release({ data: [other], error: null })
  expect((await reading).map((x) => x.name)).toEqual(['Test eggs', 'Test oats'])
})

test('a queued meal sent later is in the saved copy', async () => {
  fake.v.answer({ data: [], error: null })
  const m = await load()
  await m.listMeals(DAY)
  setOnline(false)
  await m.saveMeal(meal)
  setOnline(true)
  expect(await m.flushMeals()).toBe(1)
  expect(m.peekMeals(DAY)).toEqual([meal])
})

test('dayTotals counts a meal saved while it was loading', async () => {
  const m = await load()
  const h = hold()
  fake.v.answer(h.answer)
  const reading = m.dayTotals(DAY, DAY)
  await m.saveMeal(meal)
  fake.v.answer({ data: [{ id: meal.id, day: DAY, kcal: 400 }], error: null })
  h.release({ data: [], error: null })
  expect(await reading).toEqual({ [DAY]: 400 })
})

test('budget is remembered', async () => {
  const m = await load()
  expect(m.peekBudget()).toBeNull()
  fake.v.answer({ data: { calorie_budget: 1900 }, error: null })
  await m.getBudget()
  vi.resetModules()
  expect((await load()).peekBudget()).toEqual({ base: 1900, changes: [] })
})

test('offline, the budget is the last one loaded', async () => {
  fake.v.answer({ data: { calorie_budget: 1900 }, error: null })
  const m = await load()
  await m.getBudget()
  fake.v.fail(new TypeError('Failed to fetch'))
  expect(await m.getBudget()).toEqual({ base: 1900, changes: [] })
})

test('a day not loaded yet has no meals once this device has loaded any day', async () => {
  fake.v.answer({ data: [meal], error: null })
  const m = await load()
  await m.listMeals(DAY)
  expect(m.peekMeals('2000-01-04')).toEqual([])
})


test('21.12: a meal older than 7 days is refused before anything is sent', async () => {
  const { saveMeal, LOCKED_MESSAGE } = await load()
  const now = new Date('2000-01-11T12:00:00Z') // 8 days after the meal
  await expect(saveMeal(meal, now)).rejects.toThrow(LOCKED_MESSAGE)
  expect(fake.v.calls).toHaveLength(0)
  fake.v.answer({ data: null, error: null })
  expect(await saveMeal(meal, new Date('2000-01-10T12:00:00Z'))).toBe('saved') // exactly 7 days after: still open
})

// --- 23.12: a target that changes from a day on ---

const targets = (base: number, changes: unknown[]) => {
  fake.v.answer({ data: { calorie_budget: base }, error: null })
  fake.v.answer({ data: changes, error: null })
}

test('budgetOn: each day keeps the target it had; a change counts from its own day on', async () => {
  const { budgetOn } = await load()
  const b = { base: 2000, changes: [{ from_day: '2000-01-05', kcal: 1800 }, { from_day: '2000-01-10', kcal: 2100 }] }
  expect(['1999-06-01', '2000-01-04', '2000-01-05', '2000-01-09', '2000-01-10', '2030-01-01'].map((d) => budgetOn(b, d)))
    .toEqual([2000, 2000, 1800, 1800, 2100, 2100])
})

test('a new target is written for today (Bucharest) only, never into settings', async () => {
  const { saveBudget } = await load()
  expect(await saveBudget(1700, new Date('2000-01-03T22:30:00Z'))).toBe('saved') // 00:30 on 4 Jan in Bucharest
  expect(fake.v.calls.map((c: any) => c.table)).toEqual(['calorie_target'])
  expect(fake.v.op(fake.v.calls[0], 'upsert')).toEqual([{ from_day: '2000-01-04', kcal: 1700 }, { onConflict: 'user_id,from_day' }])
})

test('a saved target shows at once; a second change the same day replaces the first', async () => {
  const m = await load()
  targets(2000, [])
  await m.getBudget()
  await m.saveBudget(1700)
  await m.saveBudget(1750)
  expect(m.peekBudget()).toEqual({ base: 2000, changes: [{ from_day: DAY, kcal: 1750 }] })
})

test('offline, a target keeps the day it was set on, even when it is sent the next day', async () => {
  const m = await load()
  targets(2000, [])
  await m.getBudget()
  setOnline(false)
  expect(await m.saveBudget(1700)).toBe('queued')
  expect(m.mealsPending()).toBe(true)
  expect(m.budgetOn(m.peekBudget()!, DAY)).toBe(1700)
  expect(m.budgetOn(m.peekBudget()!, '2000-01-02')).toBe(2000)
  vi.setSystemTime(new Date('2000-01-04T12:00:00Z'))
  setOnline(true)
  expect(await m.flushMeals()).toBe(1)
  expect(fake.v.op(fake.v.calls.at(-1), 'upsert')[0]).toEqual({ from_day: DAY, kcal: 1700 })
  expect(m.mealsPending()).toBe(false)
})

test('an answer older than a saved target is dropped', async () => {
  const m = await load()
  targets(2000, [])
  await m.getBudget()
  const h = hold()
  fake.v.answer(h.answer)
  fake.v.answer({ data: [], error: null })
  const reading = m.getBudget()
  await m.saveBudget(1700)
  h.release({ data: { calorie_budget: 2000 }, error: null })
  expect(m.budgetOn(await reading, DAY)).toBe(1700)
  expect(m.budgetOn(m.peekBudget()!, DAY)).toBe(1700)
})

test('the copy saved by the earlier version (a plain number) is still read', async () => {
  localStorage.setItem('cache:budget', '1900')
  expect((await load()).peekBudget()).toEqual({ base: 1900, changes: [] })
})

test('30.12: Junk is no longer a type; meals still carrying it show and save as Snack', async () => {
  const junk = { ...meal, name: 'Junk', kind: 'Junk' as any }
  localStorage.setItem('cache:meals', JSON.stringify({ [DAY]: [junk] })) // a copy saved by an older version
  const m = await load()
  expect(m.MEAL_KINDS).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack'])
  expect(m.peekMeals(DAY)).toEqual([{ ...meal, name: 'Snack', kind: 'Snack' }])
  fake.v.answer({ data: [junk], error: null })
  expect(await m.listMeals(DAY)).toEqual([{ ...meal, name: 'Snack', kind: 'Snack' }])
  await m.saveMeal(junk)
  const ups = fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))
  expect(fake.v.op(ups[0], 'upsert')[0]).toMatchObject({ name: 'Snack', kind: 'Snack' })
})
