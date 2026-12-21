import { DEFAULTS } from '../data/settings'
import type { Routine, Workout } from '../data/workouts'
import { lastSets, routineLine, setsText, startFrom, tickSet, weekDays, weekState, weekTarget, workoutLine, openWorkout, exerciseNames } from './workouts'

// Made-up data.
const routine: Routine = { id: 'r1', name: 'Test routine', notes: '', position: 0, archived: false, exercises: [{ name: 'Pushups', sets: 3 }, { name: 'Curl', sets: 2 }] }
const w = (over: Partial<Workout>): Workout => ({
  id: 'w', day: '2000-01-03', kind: 'routine', routine_id: 'r1', name: 'Test routine', started_at: '2000-01-03T10:00:00.000Z',
  ended_at: '2000-01-03T10:40:00.000Z', body_kg: null, notes: '', minutes: null, km: null, exercises: [], finished: true, ...over,
})
const set = (reps: number | null, kg: number | null = null, done = true) => ({ kg, reps, note: '', done })

test('weekDays runs Monday to Sunday', () => {
  // 2000-01-05 is a Wednesday.
  expect(weekDays('2000-01-05')).toEqual(['2000-01-03', '2000-01-04', '2000-01-05', '2000-01-06', '2000-01-07', '2000-01-08', '2000-01-09'])
  expect(weekDays('2000-01-09')[0]).toBe('2000-01-03')
})

test('the weekly target counts days, not workouts; unfinished ones do not count', () => {
  const list = [
    w({ id: 'a', day: '2000-01-03' }), w({ id: 'b', day: '2000-01-03', kind: 'run' }),
    w({ id: 'c', day: '2000-01-04', kind: 'box' }), w({ id: 'd', day: '2000-01-05', finished: false }),
    w({ id: 'e', day: '2000-01-02' }), // previous week
  ]
  const s = weekState(list, '2000-01-05', 5) // made-up target
  expect(s.count).toBe(2)
  expect(s.toGo).toBe(3)
  expect(s.daysLeft).toBe(5) // Wed (today, nothing finished) to Sun
  expect(s.days.map((d) => d.state)).toEqual(['done', 'done', 'today', 'future', 'future', 'future', 'future'])
})

test('a day with a workout today is done, not counted as left', () => {
  const s = weekState([w({ day: '2000-01-05' })], '2000-01-05')
  expect(s.days[2].state).toBe('done')
  expect(s.daysLeft).toBe(4)
})

test('weekTarget: the setting, else the neutral default', () => {
  expect(weekTarget({ workouts_per_week: 5 })).toBe(5)
  expect(weekTarget({ workouts_per_week: null })).toBe(DEFAULTS.workouts_per_week)
  expect(weekState([], '2000-01-05').toGo).toBe(DEFAULTS.workouts_per_week)
})

test('lastSets takes the newest finished workout with the exercise, done sets only', () => {
  const list = [
    w({ id: 'old', day: '2000-01-03', exercises: [{ name: 'Pushups', sets: [set(8), set(8)] }] }),
    w({ id: 'new', day: '2000-01-04', exercises: [{ name: 'pushups', sets: [set(10), set(9), set(null, null, false)] }] }),
    w({ id: 'open', day: '2000-01-05', finished: false, exercises: [{ name: 'Pushups', sets: [set(12)] }] }),
  ]
  expect(lastSets(list, 'Pushups')!.map((s) => s.reps)).toEqual([10, 9])
  expect(lastSets(list, 'Pushups', 'new')!.map((s) => s.reps)).toEqual([8, 8])
  expect(lastSets(list, 'Squat')).toBeNull()
})

test('setsText shows reps only, even for sets saved with kg before 20.12', () => {
  expect(setsText([set(10, 8), set(10, 8)])).toBe('10 · 10')
  expect(setsText([set(10), set(9)])).toBe('10 · 9')
  expect(setsText([set(10, 8), set(null, 10)])).toBe('10 · –')
  expect(setsText(null)).toBe('')
})


test('startFrom makes one empty row per planned set', () => {
  const s = startFrom(routine, 'x', '2000-01-03', '2000-01-03T10:00:00.000Z')
  expect(s.exercises.map((e) => e.sets.length)).toEqual([3, 2])
  expect(s.finished).toBe(false)
  expect(s.body_kg).toBeNull()
  expect(s.ended_at).toBeNull()
})

test('a tick with nothing typed copies the hint reps (never kg); untick keeps the numbers', () => {
  const t = tickSet(set(null, null, false), set(10, 8))
  expect(t).toEqual({ kg: null, reps: 10, note: '', done: true })
  expect(tickSet(set(12, null, false), set(10, 8))).toEqual({ kg: null, reps: 12, note: '', done: true })
  expect(tickSet(t, undefined)).toEqual({ ...t, done: false })
})

test('lines for history and the routine card', () => {
  expect(workoutLine(w({ exercises: [{ name: 'Pushups', sets: [set(10), set(10), set(null, null, false)] }] }))).toBe('40 min · 2 sets')
  expect(workoutLine(w({ kind: 'run', started_at: null, ended_at: null, minutes: 30, km: 5.2 }))).toBe('30 min · 5.2 km')
  const fmt = (d: string) => d.slice(8)
  expect(routineLine(routine, [], fmt)).toBe('2 exercises · 5 sets')
  expect(routineLine(routine, [w({ day: '2000-01-04' })], fmt)).toBe('2 exercises · 5 sets · about 40 min · last done 04')
})

test('openWorkout finds the unfinished routine workout; exerciseNames has no repeats', () => {
  expect(openWorkout([w({ id: 'a' }), w({ id: 'b', finished: false })])?.id).toBe('b')
  expect(openWorkout([w({ kind: 'run', finished: false })])).toBeNull()
  expect(exerciseNames([routine], [w({ exercises: [{ name: 'pushups', sets: [] }, { name: 'Plank', sets: [] }] })])).toEqual(['Pushups', 'Curl', 'Plank'])
})
