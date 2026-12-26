import { DEFAULT_ITEMS, EMPTY_DAY, mergeItems } from '../health/checks'
import { bucharestTime, MEASURE_KEYS, type Measures } from '../health/measure'
import { bucharestWeekday, measurementsCard, todos, type TodoInput } from './firstThing'

const THU = '2026-12-24'
// Made-up saved times for the built-in items (overrides in energy_item).
const TIMES: Record<string, string> = { shower: '09:30', meditation: '10:30', sunlight: '15:00', workout: '17:30', recharge: '19:15', parents: '20:30', friend: '20:30' }
const ITEMS = mergeItems(DEFAULT_ITEMS.map((d) => ({ id: d.id, title: d.title, label: d.label, icon: d.icon, deadline: TIMES[d.id], added_on: '2000-01-01', removed_on: null })))
const base = (over: Partial<TodoInput> = {}): TodoInput => ({ day: EMPTY_DAY, dayIso: THU, now: bucharestTime(THU, '10:00'), workoutDays: new Set([THU]), items: ITEMS, ...over })
const kinds = (i: TodoInput) => todos(i).map((t) => t.kind)

test('open checks in the Life energy order (by time, 20.12); nothing else (calories, lists, measurements have their own cards)', () => {
  expect(kinds(base())).toEqual(['shower', 'meditation', 'sunlight', 'recharge', 'parents', 'friend'])
})

test('late first, then the Life energy order', () => {
  expect(kinds(base({ now: bucharestTime(THU, '16:30') }))).toEqual(['shower', 'meditation', 'sunlight', 'recharge', 'parents', 'friend'])
  expect(kinds(base({ day: { ...EMPTY_DAY, shower: true, meditation: true }, now: bucharestTime(THU, '16:30') }))).toEqual(['sunlight', 'recharge', 'parents', 'friend'])
  const later = todos(base({ day: { ...EMPTY_DAY, shower: true }, now: bucharestTime(THU, '12:30') }))
  expect(later.map((t) => [t.kind, t.late])).toEqual([['meditation', true], ['sunlight', false], ['recharge', false], ['parents', false], ['friend', false]])
})

test('Workout shows every day until a workout is logged (20.12), due at its time, no tick box, opens Workouts', () => {
  // a workout yesterday (a rest day under the 2-day rule): still on Today
  const rest = todos(base({ workoutDays: new Set(['2026-12-23']) })).find((t) => t.kind === 'workout')!
  expect(rest).toMatchObject({ title: 'Workout', href: '#/health/workouts', late: false })
  expect(rest.check).toBeUndefined()
  expect(rest.due).toEqual(bucharestTime(THU, '17:30'))
  // a workout logged today: gone
  expect(kinds(base({ workoutDays: new Set([THU]) }))).not.toContain('workout')
  // after its time with none today: late
  const late = todos(base({ workoutDays: new Set(['2026-12-21']), now: bucharestTime(THU, '18:00') }))
  expect(late.find((t) => t.kind === 'workout')!.late).toBe(true)
})

test('hand checks carry their check id; done checks leave', () => {
  const list = todos(base({ day: { ...EMPTY_DAY, sunlight: true } }))
  expect(list.find((t) => t.kind === 'sunlight')).toBeUndefined()
  expect(list.filter((t) => t.kind !== 'recharge').every((t) => t.check === t.kind)).toBe(true)
  expect(list.find((t) => t.kind === 'recharge')).toMatchObject({ href: '#/health/hobbies' })
  expect(list.find((t) => t.kind === 'recharge')!.check).toBeUndefined()
})

test('everything done → empty list', () => {
  const day = { ...EMPTY_DAY, shower: true, meditation: true, sunlight: true, parents: true, friend: true, recharge: true }
  expect(todos(base({ day }))).toEqual([])
})

const m = (n: number): Measures => Object.fromEntries(MEASURE_KEYS.map((k, i) => [k, i < n ? 50 : null])) as Measures

test('weekday in Bucharest, Monday = 0', () => {
  expect(bucharestWeekday(bucharestTime('2026-12-21', '00:00'))).toBe(0)
  expect(bucharestWeekday(bucharestTime('2026-12-27', '23:59'))).toBe(6)
})

test('Measurements card: Mon–Wed none; Thu/Fri dark; Sat/Sun yellow; a taken week none; 4 of 7 is not taken', () => {
  const on = (day: string, t = '12:00') => bucharestTime(day, t)
  for (const d of ['2026-12-21', '2026-12-22', '2026-12-23']) expect(measurementsCard(m(0), on(d))).toBeNull()
  expect(measurementsCard(m(4), on('2026-12-24', '00:00'))).toBe('dark')
  expect(measurementsCard(m(0), on('2026-12-25', '23:59'))).toBe('dark')
  expect(measurementsCard(m(0), on('2026-12-26', '00:00'))).toBe('warn')
  expect(measurementsCard(m(6), on('2026-12-27', '23:59'))).toBe('warn')
  expect(measurementsCard(m(7), on('2026-12-27'))).toBeNull()
})

test('an added item (20.12) shows with its own title, icon and tick; a removed built-in does not', async () => {
  const { mergeItems } = await import('../health/checks')
  const items = mergeItems([
    { id: 'a1', title: 'Read 20 pages', label: 'Read', icon: 'book', deadline: '21:30', added_on: THU, removed_on: null },
    { id: 'recharge', title: 'Recharge', label: 'Recharge', icon: 'leaf', deadline: '19:00', added_on: THU, removed_on: THU },
  ])
  const list = todos(base({ items }))
  expect(list.map((t) => t.kind)).toEqual(['shower', 'meditation', 'sunlight', 'parents', 'friend', 'a1'])
  expect(list.at(-1)).toMatchObject({ title: 'Read 20 pages', icon: 'book', check: 'a1', href: '#/health/energy' })
})
