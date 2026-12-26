import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'

const m = vi.hoisted(() => ({
  peekRoutines: vi.fn(), listRoutines: vi.fn(), peekWorkouts: vi.fn(), listWorkouts: vi.fn(),
  saveWorkout: vi.fn(), deleteWorkout: vi.fn(), saveRoutine: vi.fn(), listWorkoutsBetween: vi.fn(),
}))
vi.mock('../../data/workouts', () => ({ ...m, WORKOUTS_CHANGED: 'workouts:changed' }))
const setCheck = vi.hoisted(() => vi.fn())
vi.mock('../../data/checkins', () => ({ setCheck, peekDay: () => null }))
vi.mock('../../data/measurements', () => ({ peekWeeks: () => [{ week: 1, weight_kg: 99.9 }] }))
// Settings come from the device copy only (no server in tests).
vi.mock('../../data/settings', async (orig) => {
  const real = await orig<typeof import('../../data/settings')>()
  return { ...real, loadSettings: async () => real.peekSettings() }
})
import { Workouts } from './Workouts'
import { SessionLog } from './SessionLog'

// Made-up data. 2000-01-05 is a Wednesday.
const NOW = new Date('2000-01-05T10:00:00Z')
const routine = { id: 'r1', name: 'Test routine', notes: '', position: 0, archived: false, exercises: [{ name: 'Pushups', sets: 2 }, { name: 'Curl', sets: 1 }] }
const base = { routine_id: 'r1', body_kg: null, notes: '', minutes: null, km: null, ended_at: '2000-01-03T10:40:00.000Z' }
const done = { ...base, id: 'w1', day: '2000-01-03', kind: 'routine', name: 'Test routine', started_at: '2000-01-03T10:00:00.000Z', finished: true,
  exercises: [{ name: 'Pushups', sets: [{ kg: null, reps: 10, note: '', done: true }, { kg: null, reps: 9, note: '', done: true }] }, { name: 'Curl', sets: [{ kg: 8, reps: 10, note: '', done: true }] }] }
const run = { ...base, id: 'w2', day: '2000-01-04', kind: 'run', name: 'Run', routine_id: null, started_at: null, ended_at: null, minutes: 30, km: 5, finished: true, exercises: [] }

beforeEach(() => {
  localStorage.setItem('cache:settings', JSON.stringify({ workouts_per_week: 4 })) // made-up target
  for (const f of Object.values(m)) f.mockReset()
  m.peekRoutines.mockReturnValue([routine])
  m.listRoutines.mockResolvedValue([routine])
  m.peekWorkouts.mockReturnValue([run, done])
  m.listWorkouts.mockResolvedValue([run, done])
  m.saveWorkout.mockResolvedValue('saved')
  m.deleteWorkout.mockResolvedValue('saved')
  m.listWorkoutsBetween.mockResolvedValue([])
  setCheck.mockReset().mockResolvedValue('saved')
  location.hash = ''
})

test('week count, 2-letter strip, routine card, history, no stopwatch', () => {
  render(<Workouts now={NOW} />)
  expect(screen.getByTestId('week-count')).toHaveTextContent('2 of 4 this week')
  expect(screen.getByText('2 to go, 5 days left')).toBeInTheDocument()
  const days = screen.getByTestId('wo-days').children
  expect([...days].map((d) => d.textContent)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'])
  expect(days[0]).toHaveAttribute('data-state', 'done')
  expect(days[2]).toHaveAttribute('data-state', 'today')
  expect(screen.getByText(/2 exercises · 3 sets · about 40 min · last done Mon 3 Jan/)).toBeInTheDocument()
  expect(screen.getByTestId('wo-history')).toHaveTextContent('Run · 30 min · 5 km')
  expect(screen.queryByText(/pause|timer|stopwatch/i)).toBeNull()
})

test('no target saved: the neutral default', () => {
  localStorage.removeItem('cache:settings')
  render(<Workouts now={NOW} />)
  expect(screen.getByTestId('week-count')).toHaveTextContent('2 of 3 this week')
})

test('Start makes an unfinished workout from the routine and opens it', () => {
  render(<Workouts now={NOW} />)
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  const w = m.saveWorkout.mock.calls[0][0]
  expect(w).toMatchObject({ kind: 'routine', routine_id: 'r1', day: '2000-01-05', finished: false, body_kg: null })
  expect(w.exercises.map((e: any) => e.sets.length)).toEqual([2, 1])
  expect(location.hash).toBe(`#/health/workouts?session=${w.id}`)
})

test('an activity counts toward the weekly target; nothing is ticked by hand (Workout is automatic, F3)', async () => {
  render(<Workouts now={NOW} />)
  fireEvent.click(screen.getByRole('button', { name: 'Boxing' }))
  fireEvent.input(screen.getByLabelText('Minutes'), { target: { value: '20' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(m.saveWorkout).toHaveBeenCalled())
  expect(m.saveWorkout.mock.calls[0][0]).toMatchObject({ kind: 'box', name: 'Shadowboxing', minutes: 20, day: '2000-01-05', finished: true })
  expect(setCheck).not.toHaveBeenCalled()
})

test('Run offers a new run or a past one; the past one opens the form', async () => {
  render(<Workouts now={NOW} />)
  fireEvent.click(screen.getByRole('button', { name: 'Run' }))
  expect(screen.getByRole('button', { name: 'Start a run' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Log a past run' }))
  expect(screen.queryByRole('button', { name: 'Start a run' })).toBeNull()
  fireEvent.input(screen.getByLabelText('Minutes'), { target: { value: '30' } })
  fireEvent.input(screen.getByLabelText('Km'), { target: { value: '5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(m.saveWorkout).toHaveBeenCalled())
  expect(m.saveWorkout.mock.calls[0][0]).toMatchObject({ kind: 'run', minutes: 30, km: 5, seconds: null })
})

test('a recorded run keeps its seconds and times when only the km are corrected', async () => {
  const rec = { ...run, seconds: 1934, minutes: 32, km: 5.23, started_at: '2000-01-04T07:00:00.000Z', ended_at: '2000-01-04T07:35:00.000Z' }
  m.peekWorkouts.mockReturnValue([rec]); m.listWorkouts.mockResolvedValue([rec])
  render(<Workouts now={NOW} />)
  fireEvent.click(within(screen.getByTestId('wo-history')).getByText('Run · 32:14 · 5.23 km'))
  fireEvent.input(screen.getByLabelText('Km'), { target: { value: '5.4' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(m.saveWorkout).toHaveBeenCalled())
  expect(m.saveWorkout.mock.calls[0][0]).toMatchObject({ seconds: 1934, minutes: 32, km: 5.4, started_at: rec.started_at })
})

test('History grid replaces Progress: filter = All workouts + each exercise; list renamed "Past workouts"', async () => {
  // Wed 23.12.2026; made-up workouts on Mon 21 (Pushups + Curl) and Tue 22 (a run).
  const d21 = { ...done, day: '2026-12-21' }, d22 = { ...run, day: '2026-12-22' }
  m.peekWorkouts.mockReturnValue([d22, d21])
  m.listWorkouts.mockResolvedValue([d22, d21])
  render(<Workouts now={new Date('2026-12-23T10:00:00Z')} />)
  expect(screen.queryByText('Progress')).toBeNull()
  expect(screen.getByText('Past workouts')).toBeInTheDocument()
  const filter = screen.getByLabelText('Filter') as HTMLSelectElement
  expect([...filter.options].map((o) => o.textContent)).toEqual(['All workouts', 'Pushups', 'Curl'])
  expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true') // 26.12: every history opens on Week
  expect(screen.getByTestId('hist-title')).toHaveTextContent('21–27 Dec 2026')
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  const day = (n: number) => screen.getByTestId('hist-month').querySelector(`[data-day="2026-12-${n}"]`) as HTMLElement
  expect(day(21)).toHaveAttribute('data-state', 'done')
  expect(day(22)).toHaveAttribute('data-state', 'done') // a run counts as a workout
  expect(day(20)).toHaveAttribute('data-state', 'miss') // no workout
  expect(day(18)).toHaveAttribute('data-state', 'none') // before 19.12: no data
  fireEvent.change(filter, { target: { value: 'Curl' } })
  expect(day(21)).toHaveAttribute('data-state', 'done')
  expect(day(22)).toHaveAttribute('data-state', 'miss')
  fireEvent.click(day(21))
  expect(screen.getByTestId('hist-day')).toHaveTextContent('Pushups')
  await waitFor(() => expect(m.listWorkoutsBetween).toHaveBeenCalledWith('2026-12-01', '2026-12-31'))
})

test('an unfinished workout shows Resume', () => {
  const open = { ...done, id: 'w3', day: '2000-01-05', finished: false, ended_at: null, exercises: [{ name: 'Pushups', sets: [{ kg: null, reps: null, note: '', done: false }] }] }
  m.peekWorkouts.mockReturnValue([open, run, done])
  render(<Workouts now={NOW} />)
  expect(screen.getByTestId('resume-card')).toHaveTextContent('0 of 1 sets')
  expect(screen.getByRole('link', { name: 'Resume' })).toHaveAttribute('href', '#/health/workouts?session=w3')
})

test('session log: hints from last time, a tick copies them, add set, Finish ticks nothing by hand', async () => {
  const open = { ...done, id: 'w3', day: '2000-01-05', finished: false, ended_at: null, started_at: '2000-01-05T09:00:00.000Z',
    exercises: [{ name: 'Pushups', sets: [{ kg: null, reps: null, note: '', done: false }, { kg: null, reps: null, note: '', done: false }] }] }
  m.peekWorkouts.mockReturnValue([open, run, done])
  render(<SessionLog id="w3" />)
  expect(screen.getByLabelText('Pushups set 1 reps')).toHaveAttribute('placeholder', '10')
  expect(screen.getByLabelText('Pushups set 2 reps')).toHaveAttribute('placeholder', '9')
  expect(screen.getByText('last time: 10 · 9')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Pushups set 1 done' }))
  expect(screen.getByLabelText('Pushups set 1 reps')).toHaveValue('10')
  expect(m.saveWorkout.mock.calls.at(-1)![0].exercises[0].sets[0]).toEqual({ kg: null, reps: 10, note: '', done: true })
  fireEvent.click(screen.getByRole('button', { name: '+ Add set' }))
  expect(screen.getByLabelText('Pushups set 3 reps')).toBeInTheDocument()
  expect(screen.getByTestId('sets-done')).toHaveTextContent('1 of 3 sets')
  fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
  await waitFor(() => expect(location.hash).toBe('#/health/workouts'))
  const fin = m.saveWorkout.mock.calls.at(-1)![0]
  expect(fin.finished).toBe(true)
  expect(fin.ended_at).not.toBeNull()
  expect(setCheck).not.toHaveBeenCalled()
})

test('session log shows reps and a tick per set only: no body weight, notes, kg, date or times (20.12)', () => {
  const open = { ...done, id: 'w3', day: '2000-01-05', finished: false, ended_at: null, started_at: '2000-01-05T09:00:00.000Z',
    exercises: [{ name: 'Pushups', sets: [{ kg: 5, reps: null, note: 'old', done: false }] }] }
  m.peekWorkouts.mockReturnValue([open, run, done])
  render(<SessionLog id="w3" />)
  expect(screen.getByLabelText('Pushups set 1 reps')).toBeInTheDocument()
  for (const gone of [/body weight/i, /^notes/i, /kg$/i, /^date$/i, /^start$/i, /^end$/i]) expect(screen.queryByLabelText(gone)).toBeNull()
  fireEvent.input(screen.getByLabelText('Pushups set 1 reps'), { target: { value: '12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Pushups set 1 done' }))
  // kg and note saved before stay untouched in the database
  expect(m.saveWorkout.mock.calls.at(-1)![0].exercises[0].sets[0]).toEqual({ kg: 5, reps: 12, note: 'old', done: true })
})

test('after Finish is tapped, an edit cannot undo it (inputs locked, nothing more saved)', async () => {
  const open = { ...done, id: 'w3', day: '2000-01-05', finished: false, ended_at: null, started_at: '2000-01-05T09:00:00.000Z',
    exercises: [{ name: 'Pushups', sets: [{ kg: null, reps: null, note: '', done: false }] }] }
  m.peekWorkouts.mockReturnValue([open, run, done])
  let release!: (v: string) => void
  m.saveWorkout.mockReturnValue(new Promise((r) => { release = r }))
  const { unmount } = render(<SessionLog id="w3" />)
  fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
  expect(screen.getByLabelText('Pushups set 1 reps')).toBeDisabled()
  fireEvent.input(screen.getByLabelText('Pushups set 1 reps'), { target: { value: '7' } })
  release('saved')
  await waitFor(() => expect(location.hash).toBe('#/health/workouts'))
  unmount()
  expect(m.saveWorkout).toHaveBeenCalledTimes(1)
  expect(m.saveWorkout.mock.calls[0][0].finished).toBe(true)
})

const swipeOpen = (el: HTMLElement) => {
  const sw = el.closest('[data-testid="swipe-row"]') as HTMLElement
  fireEvent.pointerDown(sw, { button: 0, clientX: 300, clientY: 10, pointerId: 1 })
  fireEvent.pointerMove(sw, { clientX: 200, clientY: 12, pointerId: 1 })
  fireEvent.pointerUp(sw, { clientX: 200, clientY: 12, pointerId: 1 })
}

test('F7 swipe a past workout: Trash deletes it, Undo saves it back', async () => {
  render(<Workouts now={NOW} />)
  const list = screen.getByTestId('wo-history')
  swipeOpen(within(list).getByText(/Run · 30 min/))
  fireEvent.click(within(list).getByRole('button', { name: /^Trash Run/ }))
  await waitFor(() => expect(m.deleteWorkout).toHaveBeenCalledWith('w2'))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(m.saveWorkout).toHaveBeenCalledWith(expect.objectContaining({ id: 'w2', km: 5 })))
})
