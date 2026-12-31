import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { EMPTY_DAY, type DayChecks } from '../../health/checks'

const getDay = vi.hoisted(() => vi.fn())
const listDays = vi.hoisted(() => vi.fn())
const setCheck = vi.hoisted(() => vi.fn())
const peekDay = vi.hoisted(() => vi.fn())
const listWorkouts = vi.hoisted(() => vi.fn())
const peekWorkouts = vi.hoisted(() => vi.fn())
const listWorkoutsBetween = vi.hoisted(() => vi.fn())
vi.mock('../../data/checkins', () => ({ getDay, listDays, setCheck, peekDay }))
vi.mock('../../data/workouts', () => ({ listWorkouts, peekWorkouts, listWorkoutsBetween, WORKOUTS_CHANGED: 'workouts:changed' }))
// Tested on its own (Patterns.test.tsx).
vi.mock('./Patterns', () => ({ Patterns: () => null }))
const itemRows = vi.hoisted(() => ({ v: [] as any[] }))
const saveItem = vi.hoisted(() => vi.fn())
// Made-up saved times for the built-in items (overrides in energy_item); a test's rows go on top (same id replaces).
const TIMES = vi.hoisted((): Record<string, string> => ({ shower: '09:30', meditation: '10:30', sunlight: '15:00', workout: '17:30', recharge: '19:15', parents: '20:30', friend: '20:30' }))
vi.mock('../../data/energyItems', async (orig) => {
  const real: any = await orig()
  const { mergeItems, DEFAULT_ITEMS } = await import('../../health/checks')
  const rows = () => {
    const base = DEFAULT_ITEMS.map((d) => ({ id: d.id, title: d.title, label: d.label, icon: d.icon, deadline: TIMES[d.id], added_on: '2000-01-01', removed_on: null }))
    return mergeItems([...base.filter((b) => !itemRows.v.some((r) => r.id === b.id)), ...itemRows.v])
  }
  return { ...real, saveItem, peekItems: rows, listItems: async () => rows() }
})
const hobbyRows = vi.hoisted(() => ({ v: [] as any[] }))
vi.mock('../../data/hobbies', () => ({ peekHobbies: () => hobbyRows.v, listHobbies: async () => hobbyRows.v, HOBBIES_CHANGED: 'hobbies:changed' }))
import { LifeEnergy } from './LifeEnergy'
import { LONG_PRESS_MS } from '../../ui/useHold'
const LONG = LONG_PRESS_MS + 60

const none: DayChecks = { ...EMPTY_DAY }
// Bucharest = UTC+2 in December. Thu 24.12.2026 (after F3 went live on 20.12).
const THU = '2026-12-24'
const local = (hhmm: string, day = THU) => new Date(`${day}T${hhmm}:00+02:00`)
const wo = (day: string) => ({ id: `w${day}`, day, kind: 'routine', finished: true, exercises: [] })

async function show(now: Date, day: Partial<DayChecks> = {}, days: Record<string, Partial<DayChecks>> = {}, workouts = [wo(THU)]) {
  getDay.mockResolvedValue({ ...none, ...day })
  listDays.mockResolvedValue(Object.fromEntries(Object.entries(days).map(([k, v]) => [k, { ...none, ...v }])))
  listWorkouts.mockResolvedValue(workouts)
  render(<LifeEnergy now={now} />)
  await screen.findByTestId('checks')
}
const row = (id: string) => screen.getByTestId('checks').querySelector(`[data-check="${id}"]`) as HTMLElement
const box = (id: string) => within(row(id)).getByRole('button', { name: /^(Mark|Untick) / })

beforeEach(() => {
  getDay.mockReset(); listDays.mockReset(); listWorkouts.mockReset()
  peekDay.mockReset().mockReturnValue(null)
  peekWorkouts.mockReset().mockReturnValue(null)
  listWorkoutsBetween.mockReset().mockResolvedValue([])
  setCheck.mockReset().mockResolvedValue('saved')
  saveItem.mockReset().mockResolvedValue('saved')
  itemRows.v = []
  hobbyRows.v = []
})

test('7 rows by time (done ones last): 5 hand checks with deadlines + Workout and Hobbies (saved times)', async () => {
  await show(local('08:59'))
  const rows = [...screen.getByTestId('checks').querySelectorAll('[data-check]')].map((r) => r.getAttribute('data-check'))
  expect(rows).toEqual(['shower', 'meditation', 'sunlight', 'recharge', 'parents', 'friend', 'workout']) // the workout is logged
  expect(row('shower')).toHaveTextContent('by 09:30')
  expect(row('meditation')).toHaveTextContent('by 10:30')
  expect(row('parents')).toHaveTextContent('by 20:30')
  expect(row('friend')).toHaveTextContent('by 20:30')
  expect(row('sunlight')).toHaveTextContent('by 15:00')
  expect(row('recharge')).toHaveTextContent('by 19:15')
})

test('the tick box on the right ticks: greyed and crossed out; tap again unticks', async () => {
  await show(local('08:59'))
  fireEvent.click(box('sunlight'))
  await waitFor(() => expect(setCheck).toHaveBeenCalledWith(THU, 'sunlight', true))
  expect(row('sunlight')).toHaveClass('is-done')
  expect(box('sunlight')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(box('sunlight'))
  await waitFor(() => expect(setCheck).toHaveBeenCalledWith(THU, 'sunlight', false))
  expect(row('sunlight')).not.toHaveClass('is-done')
})

const order = () => [...screen.getByTestId('checks').querySelectorAll('[data-check]')].map((r) => r.getAttribute('data-check'))
test('26.12: a done check drops to the bottom, done ones in time order; unticked it is back at its time; no rings', async () => {
  await show(local('08:59'), {}, {}, [wo('2026-12-21')]) // workout open
  const byTime = ['shower', 'meditation', 'sunlight', 'workout', 'recharge', 'parents', 'friend']
  expect(order()).toEqual(byTime)
  expect(document.querySelector('.energy .ring')).toBeNull()
  fireEvent.click(box('sunlight'))
  await waitFor(() => expect(order()).toEqual(['shower', 'meditation', 'workout', 'recharge', 'parents', 'friend', 'sunlight']))
  fireEvent.click(box('shower'))
  await waitFor(() => expect(order()).toEqual(['meditation', 'workout', 'recharge', 'parents', 'friend', 'shower', 'sunlight']))
  fireEvent.click(box('sunlight'))
  await waitFor(() => expect(order()).toEqual(['meditation', 'sunlight', 'workout', 'recharge', 'parents', 'friend', 'shower']))
  fireEvent.click(box('shower'))
  await waitFor(() => expect(order()).toEqual(byTime))
})

test('26.12: on a new day every check is back at its time', async () => {
  getDay.mockImplementation(async (d: string) => (d === THU ? { ...none, shower: true } : { ...none }))
  listDays.mockResolvedValue({}); listWorkouts.mockResolvedValue([])
  const { rerender } = render(<LifeEnergy now={local('23:58')} />)
  await screen.findByTestId('checks')
  expect(order().at(-1)).toBe('shower')
  rerender(<LifeEnergy now={local('00:01', '2026-12-25')} />)
  await waitFor(() => expect(order()[0]).toBe('shower'))
})

test('Workout has no tick box: done by a logged workout today; it links to Workouts', async () => {
  await show(local('08:59'))
  expect(row('workout')).toHaveAttribute('data-status', 'done')
  expect(within(row('workout')).queryByRole('button')).toBeNull()
  expect(within(row('workout')).getByRole('link')).toHaveAttribute('href', '#/health/workouts')
})

test('Workout after a workout 2 days ago: not needed today, and 6 ticks = 100%', async () => {
  const six = { shower: true, meditation: true, sunlight: true, parents: true, friend: true, recharge: true }
  await show(local('08:59'), six, {}, [wo('2026-12-22')])
  expect(row('workout')).toHaveTextContent('not needed today')
  expect(screen.getByTestId('hist-day')).toHaveTextContent('100% done · now')
})

test('Workout after 3 days: open, then late after its time (red row)', async () => {
  await show(local('19:30'), { shower: true, meditation: true, sunlight: true, parents: true, friend: true, recharge: true }, {}, [wo('2026-12-21')])
  expect(row('workout')).toHaveAttribute('data-status', 'late')
  expect(row('workout')).toHaveTextContent('late · last Mon')
  expect(screen.getByTestId('hist-day')).toHaveTextContent('86% done · now')
})

test('22.12: today is judged by the share done, live: in progress, over 50% yellow, all done blue', async () => {
  itemRows.v = [{ id: 'a1', title: 'Read', label: 'Read', icon: 'book', deadline: '21:30', added_on: '2000-01-01', removed_on: null }]
  await show(local('12:30'), { shower: true, meditation: true, recharge: true })
  const cell = () => screen.getByTestId('hist-week').querySelector(`[data-day="${THU}"]`)
  expect(cell()).toHaveAttribute('data-state', 'open') // 4 of 8 with the workout
  fireEvent.click(box('sunlight')) // 5 of 8
  await waitFor(() => expect(cell()).toHaveAttribute('data-state', 'warn'))
  for (const id of ['parents', 'friend', 'a1']) fireEvent.click(box(id))
  await waitFor(() => expect(cell()).toHaveAttribute('data-state', 'good'))
})

test('History (F4): filters, Month view, a day before F3 has no Shower square, tap shows the day', async () => {
  // listDays answers for the last 7 days and for the month range alike.
  await show(local('08:59'), {}, { '2026-12-19': { friend: true }, '2026-12-21': { shower: true, sunlight: true } })
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  const filter = screen.getByLabelText('Filter') as HTMLSelectElement
  expect([...filter.options].map((o) => o.textContent)).toEqual(['Life energy', 'Shower', 'Meditation', 'Sunlight', 'Workout', 'Hobbies', 'Call family', 'Talk to a friend'])
  const day = (n: number) => screen.getByTestId('hist-month').querySelector(`[data-day="2026-12-${n}"]`) as HTMLElement
  await waitFor(() => expect(day(19)).toHaveAttribute('data-state', 'late'))
  expect(day(18)).toHaveAttribute('data-state', 'none')
  expect(day(25)).toHaveAttribute('data-state', 'none') // future
  fireEvent.change(filter, { target: { value: 'shower' } })
  expect(day(19)).toHaveAttribute('data-state', 'none') // before F3: no Shower check then
  expect(day(21)).toHaveAttribute('data-state', 'done')
  await waitFor(() => expect(day(22)).toHaveAttribute('data-state', 'miss')) // once the month range has loaded
  fireEvent.click(day(21))
  expect(screen.getByTestId('hist-day')).toHaveTextContent('Shower')
})

test('26.12: one history, like Calories: opens on this week (Mon–Sun), bars with the share done, today listed under it', async () => {
  // Tue 22.12 → Mon 21 – Sun 27.
  await show(local('08:59', '2026-12-22'), {}, { '2026-12-21': { shower: true, meditation: true, sunlight: true, recharge: true, friend: true } }, [wo('2026-12-22')])
  expect(screen.queryByText(/This week/)).toBeNull()
  expect(within(screen.getByRole('group', { name: 'View' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Week', 'Month', 'Year'])
  expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('hist-title')).toHaveTextContent('21–27 Dec 2026')
  const cols = within(screen.getByTestId('hist-week')).getAllByRole('button')
  expect(cols).toHaveLength(7)
  await waitFor(() => expect(cols[0].textContent).toMatch(/^\d+%$/))
  expect(cols[1]).toHaveAttribute('data-state', 'open') // today, 1 of 7 so far
  expect(cols[1]).toHaveTextContent('14%')
  expect(cols[2]).toBeDisabled() // tomorrow
  expect(screen.getByTestId('hist-day')).toHaveTextContent('Tue 22 Dec 2026 · 14% done · now')
})

test('offline tick says so; server error shown verbatim and the tick undone', async () => {
  setCheck.mockResolvedValueOnce('queued')
  await show(local('08:59'))
  fireEvent.click(box('parents'))
  expect(await screen.findByText('Saved offline · will sync')).toBeInTheDocument()
  setCheck.mockRejectedValueOnce(new Error('new row violates row-level security policy'))
  fireEvent.click(box('friend'))
  expect(await screen.findByRole('alert')).toHaveTextContent('new row violates row-level security policy')
  expect(box('friend')).toHaveAttribute('aria-pressed', 'false')
})

test('paints the saved copy before the server answers', () => {
  peekDay.mockImplementation((d: string) => (d === THU ? { ...none, sunlight: true } : { ...none }))
  peekWorkouts.mockReturnValue([wo(THU)])
  getDay.mockReturnValue(new Promise(() => {}))
  listDays.mockReturnValue(new Promise(() => {}))
  listWorkouts.mockReturnValue(new Promise(() => {}))
  render(<LifeEnergy now={local('08:59')} />)
  expect(box('sunlight')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('a server error keeps the checks and shows the alert', async () => {
  peekDay.mockReturnValue({ ...none })
  peekWorkouts.mockReturnValue([])
  getDay.mockRejectedValue(new Error('boom'))
  listDays.mockResolvedValue({})
  listWorkouts.mockResolvedValue([])
  render(<LifeEnergy now={local('08:59')} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(row('sunlight')).toBeInTheDocument()
})

// 20.12: add, edit (long-press / right-click), remove.
const READ = { id: 'a1', title: 'Read 20 pages', label: 'Read', icon: 'book', deadline: '21:30', added_on: THU, removed_on: null }
const dialog = () => screen.getByRole('dialog')
const field = (name: string) => within(dialog()).getByLabelText(name) as HTMLInputElement
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

test('+ Add opens a new item: no short name to fill in, it comes from the name; Save stores it from today', async () => {
  await show(local('08:59'))
  fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
  expect(within(dialog()).getByRole('heading')).toHaveTextContent('New item')
  fireEvent.input(field('Name'), { target: { value: 'Read 20 pages' } })
  expect(within(dialog()).queryByLabelText(/Short name/)).toBeNull()
  fireEvent.input(field('Time'), { target: { value: '21:30' } })
  fireEvent.click(within(dialog()).getByRole('radio', { name: 'book' }))
  expect(within(dialog()).queryByRole('button', { name: 'Remove' })).toBeNull()
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(1))
  expect(saveItem.mock.calls[0][0]).toMatchObject({ title: 'Read 20 pages', label: 'Read', icon: 'book', deadline: '21:30', added_on: THU, removed_on: null })
  expect(saveItem.mock.calls[0][0].id).toMatch(/^[0-9a-f-]{36}$/)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('an empty name is refused before saving', async () => {
  await show(local('08:59'))
  fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
  fireEvent.input(field('Name'), { target: { value: '   ' } })
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }))
  expect(within(dialog()).getByRole('alert')).toHaveTextContent('Name: 1 to 40 characters')
  expect(saveItem).not.toHaveBeenCalled()
})

test('right-click on a row opens Edit with its values; a new time is saved under the same id', async () => {
  await show(local('08:59'))
  fireEvent.contextMenu(within(row('recharge')).getByText('Hobbies'))
  expect(within(dialog()).getByRole('heading')).toHaveTextContent('Edit')
  expect(field('Name').value).toBe('Hobbies')
  expect(field('Time').value).toBe('19:15')
  expect(within(dialog()).getByRole('radio', { name: 'sparkle' })).toHaveAttribute('aria-checked', 'true')
  fireEvent.input(field('Time'), { target: { value: '14:00' } })
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'recharge', title: 'Hobbies', deadline: '14:00', removed_on: null })))
})

test('long-press (0.5 s) opens Edit, and the release does not tick', async () => {
  await show(local('08:59'))
  fireEvent.pointerDown(box('sunlight'), { clientX: 100, clientY: 100 })
  await wait(LONG)
  fireEvent.pointerUp(box('sunlight'))
  fireEvent.click(box('sunlight'))
  expect(field('Name').value).toBe('Sunlight')
  expect(setCheck).not.toHaveBeenCalled()
})

test('a finger that moves (scrolling) does not open Edit; a short tap still ticks', async () => {
  await show(local('08:59'))
  fireEvent.pointerDown(row('parents'), { clientX: 100, clientY: 100 })
  fireEvent.pointerMove(row('parents'), { clientX: 100, clientY: 130 })
  await wait(LONG)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.pointerDown(box('parents'), { clientX: 100, clientY: 100 })
  fireEvent.pointerUp(box('parents'))
  fireEvent.click(box('parents'))
  await waitFor(() => expect(setCheck).toHaveBeenCalledWith(THU, 'parents', true))
})

test('Remove asks once, then stops the item from today', async () => {
  await show(local('08:59'))
  fireEvent.contextMenu(row('friend'))
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Remove' }))
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'friend', removed_on: THU })))
})

test('Workout can be edited but not removed', async () => {
  await show(local('08:59'))
  fireEvent.contextMenu(row('workout'))
  expect(field('Name').value).toBe('Workout')
  expect(within(dialog()).queryByRole('button', { name: 'Remove' })).toBeNull()
  expect(dialog()).toHaveTextContent('Ticks itself when you log a workout.')
})

test('an added item is a row in time order; its tick saves under its id', async () => {
  itemRows.v = [READ]
  await show(local('08:59'))
  const ids = [...screen.getByTestId('checks').querySelectorAll('[data-check]')].map((r) => r.getAttribute('data-check'))
  expect(ids.at(-2)).toBe('a1') // before the done workout
  expect(row('a1')).toHaveTextContent('by 21:30')
  fireEvent.click(box('a1'))
  await waitFor(() => expect(setCheck).toHaveBeenCalledWith(THU, 'a1', true))
})

test('a removed item leaves today but keeps its History filter', async () => {
  itemRows.v = [{ ...READ, added_on: '2026-12-21', removed_on: THU }]
  await show(local('08:59'))
  expect(row('a1')).toBeNull()
  const filter = screen.getByLabelText('Filter') as HTMLSelectElement
  expect([...filter.options].map((o) => o.textContent)).toContain('Read 20 pages · removed')
})

// Review fixes (20.12).
test('a new item starts with the star icon selected', async () => {
  await show(local('08:59'))
  fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
  expect(within(dialog()).getByRole('radio', { name: 'star' })).toHaveAttribute('aria-checked', 'true')
})

test('added after its time today: it starts tomorrow and says so', async () => {
  await show(local('21:00'))
  fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
  fireEvent.input(field('Name'), { target: { value: 'Vitamins' } })
  fireEvent.input(field('Time'), { target: { value: '09:00' } })
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ title: 'Vitamins', added_on: '2026-12-25' })))
  expect(await screen.findByRole('status')).toHaveTextContent('Vitamins starts tomorrow')
})

test('a text drag that ends on the backdrop does not close the pop-up; a tap on the backdrop does', async () => {
  await show(local('08:59'))
  fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
  const backdrop = dialog().parentElement as HTMLElement
  fireEvent.pointerDown(field('Name'))
  fireEvent.click(backdrop)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.pointerDown(backdrop)
  fireEvent.click(backdrop)
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('History rest-day line uses the renamed Workout title', async () => {
  itemRows.v = [{ id: 'workout', title: 'Training', label: 'Training', icon: 'dumbbell', deadline: '17:00', added_on: THU, removed_on: null }]
  await show(local('08:59'), {}, {}, [wo('2026-12-23')])
  expect(screen.getByTestId('hist-day')).toHaveTextContent('Training · rest day')
})

const hobby = (id: string, title: string) => ({ id, title, icon: 'star', added_on: '2026-12-20', removed_on: null, created_at: id })

test('26.12 Hobbies has no tick box and opens the Hobbies tab; half done counts half', async () => {
  hobbyRows.v = [hobby('h1', 'Knitting'), hobby('h2', 'Pottery')]
  await show(local('08:59'), { h1: true })
  expect(within(row('recharge')).queryByRole('button')).toBeNull()
  expect(within(row('recharge')).getByRole('link')).toHaveAttribute('href', '#/health/hobbies')
  expect(row('recharge')).toHaveTextContent('1 of 2 · by 19:15')
  expect(row('recharge')).not.toHaveClass('is-done')
  expect(screen.getByTestId('hist-day')).toHaveTextContent('21% done · now') // workout + half of 7
  fireEvent.change(screen.getByLabelText('Filter'), { target: { value: 'recharge' } })
  expect(screen.getByTestId('hist-week').querySelector(`[data-day="${THU}"]`)).toHaveAttribute('data-state', 'half')
})

test('26.12 Hobbies is done once every hobby is; a day ticked by hand before stays done', async () => {
  hobbyRows.v = [hobby('h1', 'Knitting'), hobby('h2', 'Pottery')]
  await show(local('08:59'), { h1: true, h2: true }, { '2026-12-22': { recharge: true } })
  expect(row('recharge')).toHaveClass('is-done')
  fireEvent.change(screen.getByLabelText('Filter'), { target: { value: 'recharge' } })
  const cell = (d: string) => screen.getByTestId('hist-week').querySelector(`[data-day="${d}"]`)
  await waitFor(() => expect(cell('2026-12-22')).toHaveAttribute('data-state', 'done'))
  expect(cell('2026-12-23')).toHaveAttribute('data-state', 'miss')
})

// 31.12: tap a row to edit it; a new name asks about the past days.
const openEdit = (title: string) => fireEvent.click(screen.getByRole('button', { name: `Edit ${title}` }))
const rename = (to: string) => {
  fireEvent.input(field('Name'), { target: { value: to } })
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }))
}
const pick = (name: string) => fireEvent.click(within(dialog()).getByRole('button', { name }))

test('31.12 a tap on the row opens Edit and does not tick', async () => {
  await show(local('08:59'))
  openEdit('Meditation')
  expect(field('Name').value).toBe('Meditation')
  expect(setCheck).not.toHaveBeenCalled()
})

test('31.12 new name, From today: the old item ends today, a new one starts today', async () => {
  await show(local('08:59'))
  openEdit('Meditation')
  fireEvent.click(within(dialog()).getByRole('radio', { name: 'book' }))
  fireEvent.input(field('Time'), { target: { value: '07:15' } })
  rename('Drawing')
  expect(saveItem).not.toHaveBeenCalled()
  expect(dialog()).toHaveTextContent('Change past days too?')
  pick('From today')
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(2))
  const [fresh, old] = saveItem.mock.calls.map((c) => c[0])
  expect(fresh).toMatchObject({ title: 'Drawing', label: 'Drawing', icon: 'book', deadline: '07:15', added_on: THU, removed_on: null })
  expect(fresh.id).toMatch(/^[0-9a-f-]{36}$/)
  expect(old).toMatchObject({ id: 'meditation', title: 'Meditation', icon: 'lotus', deadline: '10:30', removed_on: THU })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('31.12 new name, Past too: the same item is renamed', async () => {
  await show(local('08:59'))
  openEdit('Meditation')
  rename('Drawing')
  pick('Past too')
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(1))
  expect(saveItem.mock.calls[0][0]).toMatchObject({ id: 'meditation', title: 'Drawing', removed_on: null })
})

test('31.12 already ticked today: the change starts tomorrow and today keeps its tick', async () => {
  await show(local('08:59'), { meditation: true })
  openEdit('Meditation')
  rename('Drawing')
  pick('From tomorrow')
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(2))
  expect(saveItem.mock.calls.map((c) => [c[0].title, c[0].added_on, c[0].removed_on])).toEqual([['Drawing', '2026-12-25', null], ['Meditation', expect.any(String), '2026-12-25']])
  expect(await screen.findByRole('status')).toHaveTextContent('Meditation is done today · Drawing starts tomorrow')
})

test('31.12 no question for a new icon or time, or for an item that began today', async () => {
  itemRows.v = [READ]
  await show(local('08:59'))
  openEdit('Meditation')
  fireEvent.input(field('Time'), { target: { value: '07:15' } })
  pick('Save')
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'meditation', deadline: '07:15' })))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  openEdit('Read 20 pages')
  rename('Read 30 pages')
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', title: 'Read 30 pages', removed_on: null })))
})

test('31.12 a refused save keeps the pop-up open, and the second try uses the same new id', async () => {
  saveItem.mockRejectedValueOnce(new Error('boom'))
  await show(local('08:59'))
  openEdit('Meditation')
  rename('Drawing')
  pick('From today')
  await waitFor(() => expect(within(dialog()).getByRole('alert')).toHaveTextContent('boom'))
  pick('From today')
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(3))
  expect(saveItem.mock.calls[1][0].id).toBe(saveItem.mock.calls[0][0].id)
})

test('31.12 an item already replaced from tomorrow does not open again today', async () => {
  itemRows.v = [{ ...READ, added_on: '2026-12-21', removed_on: '2026-12-25' }]
  await show(local('08:59'))
  openEdit('Read 20 pages')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('Read 20 pages ends today')
})
