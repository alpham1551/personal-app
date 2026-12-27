import { vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { EMPTY_DAY } from '../../health/checks'

const getDay = vi.hoisted(() => vi.fn())
const listMeals = vi.hoisted(() => vi.fn())
const getBudget = vi.hoisted(() => vi.fn())
const listWeeks = vi.hoisted(() => vi.fn())
const peek = vi.hoisted(() => ({ day: vi.fn(), weeks: vi.fn(), meals: vi.fn(), budget: vi.fn(), groceries: vi.fn(), todos: vi.fn() }))
const setCheck = vi.hoisted(() => vi.fn())
vi.mock('../../data/checkins', () => ({ getDay, setCheck, peekDay: peek.day }))
vi.mock('../../data/meals', () => ({ listMeals, getBudget, budgetOn: (b: { base: number }) => b.base, peekMeals: peek.meals, peekBudget: peek.budget, dayTotals: vi.fn(async () => ({})), saveMeal: vi.fn(), deleteMeal: vi.fn() }))
vi.mock('../../data/measurements', () => ({ listWeeks, peekWeeks: peek.weeks }))
const loadGroceries = vi.hoisted(() => vi.fn())
const runAutoAdd = vi.hoisted(() => vi.fn())
const listTodos = vi.hoisted(() => vi.fn())
vi.mock('../../data/groceries', () => ({ loadGroceries, runAutoAdd, peekGroceries: peek.groceries }))
vi.mock('../../data/todos', () => ({ listTodos, peekTodos: peek.todos }))
const listWorkouts = vi.hoisted(() => vi.fn())
vi.mock('../../data/workouts', () => ({ listWorkouts, peekWorkouts: () => null, WORKOUTS_CHANGED: 'workouts:changed' }))
// Made-up saved times for the built-in Life energy items (overrides in energy_item).
const TIMES = vi.hoisted((): Record<string, string> => ({ shower: '09:30', meditation: '10:30', sunlight: '15:00', workout: '17:30', recharge: '19:15', parents: '20:30', friend: '20:30' }))
vi.mock('../../data/energyItems', async (orig) => {
  const real: any = await orig()
  const { mergeItems, DEFAULT_ITEMS } = await import('../../health/checks')
  const rows = () => mergeItems(DEFAULT_ITEMS.map((d) => ({ id: d.id, title: d.title, label: d.label, icon: d.icon, deadline: TIMES[d.id], added_on: '2000-01-01', removed_on: null })))
  return { ...real, peekItems: rows, listItems: async () => rows() }
})
// Settings come from the device copy only (no server in tests).
vi.mock('../../data/settings', async (orig) => {
  const real = await orig<typeof import('../../data/settings')>()
  return { ...real, loadSettings: async () => real.peekSettings() }
})
const hobbyRows = vi.hoisted(() => ({ v: [] as any[] }))
vi.mock('../../data/hobbies', () => ({ peekHobbies: () => hobbyRows.v, listHobbies: async () => hobbyRows.v, HOBBIES_CHANGED: 'hobbies:changed' }))
import { Today } from './Today'

const local = (hhmm: string) => new Date(`2026-12-19T${hhmm}:00+02:00`)
// Made-up week 3 (row 14.12.2026) with 4 of 7 values; no start saved, so week 0 is worked back from the stored weeks.
const week54 = { week: 3, week_start: '2026-12-14', weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: null, hip_cm: null, thigh_cm: null, body_fat: null, updated_at: 'x' }
const week53 = { ...week54, week: 2, week_start: '2026-12-07', waist_cm: 100, hip_cm: 105, thigh_cm: 60 }

afterEach(() => vi.useRealTimers())
beforeEach(() => {
  localStorage.setItem('cache:settings', JSON.stringify({ workouts_per_week: 4 })) // made-up target
  hobbyRows.v = []
  setCheck.mockReset().mockResolvedValue('saved')
  for (const f of Object.values(peek)) f.mockReset().mockReturnValue(null)
  getDay.mockReset().mockResolvedValue({ ...EMPTY_DAY, movement: true, friend: true })
  listMeals.mockReset().mockResolvedValue([{ id: 'a', day: '2026-12-19', name: 'Test', kcal: 1100, eaten_at: '2026-12-19T08:00:00Z' }])
  getBudget.mockReset().mockResolvedValue({ base: 1800, changes: [] })
  listWeeks.mockReset().mockResolvedValue([week54, week53])
  runAutoAdd.mockReset().mockResolvedValue(0)
  loadGroceries.mockReset().mockResolvedValue({ groups: [], items: [], lines: [], autoaddWeek: null })
  listTodos.mockReset().mockResolvedValue([])
  listWorkouts.mockReset().mockResolvedValue([])
})

// Made-up lists data.
const gItem = (id: string, qty: number) => ({ id, name: `Test item ${id}`, category_id: 'c', frequency_id: 'f', position: 1, qty, auto_added: false })
const task = (id: string, title: string, due: string | null, p = {}) => ({ id, title, category: 'Task', due, done: false, done_at: null, created_at: '2026-12-01T10:00:00Z', ...p })

test('four rings with shares and links', async () => {
  render(<Today now={local('14:20')} />)
  const m = await screen.findByRole('img', { name: 'Measurements: 57%' })
  expect(m.closest('a')).toHaveAttribute('href', '#/health/measurements')
  expect((await screen.findByRole('img', { name: 'Calories: 33%' })).closest('a')).toHaveAttribute('href', '#/health/calories')
  expect(screen.getByRole('img', { name: 'Life energy: 40%' }).closest('a')).toHaveAttribute('href', '#/health/energy')
  expect((await screen.findByRole('img', { name: 'Lists: 100%' }, { timeout: 3000 })).closest('a')).toHaveAttribute('href', '#/lists')
})

test('Lists ring: "{n} left" = open to-dos (all 3 lists) + groceries to buy; done and bought do not count (20.12)', async () => {
  loadGroceries.mockResolvedValue({
    groups: [], items: [gItem('a', 2), gItem('b', 0)], autoaddWeek: null,
    lines: [{ id: 't', item_id: 'b', name: 'Test item b', qty: 1, bought_at: '2026-12-17T16:00:00Z', day: '2026-12-17' }],
  })
  listTodos.mockResolvedValue([
    task('x', 'Test call', '2026-12-30'),
    { ...task('film', 'Film A', null), category: 'Recommendation' },
    task('z', 'Test done', null, { done: true, done_at: '2026-12-19T09:00:00Z' }),
  ])
  render(<Today now={local('14:20')} />)
  // 3 left → 5 ÷ (5 + 3) = 62.5% → 63%.
  const ring = await screen.findByRole('img', { name: 'Lists: 63%' })
  expect(ring.closest('a')).toHaveTextContent('3 left')
})

test('Today runs the weekly grocery auto-add', async () => {
  render(<Today now={local('14:20')} />)
  await screen.findByRole('img', { name: 'Lists: 100%' }, { timeout: 3000 })
  expect(runAutoAdd).toHaveBeenCalledWith(local('14:20'))
})

test('21.12 Deadlines: every open task with a date, late first (red), today yellow, later blue (27.12), however far', async () => {
  listTodos.mockResolvedValue([
    task('soon', 'Test call', '2026-12-22'),
    task('far', 'Test dentist', '2027-01-22'),
    task('late', 'Test form', '2026-12-17'),
    task('week', 'Test visit', '2026-12-26'),
    task('now', 'Test today', '2026-12-19'),
    task('undated', 'Test someday', null),
    task('done', 'Test done', '2026-12-20', { done: true, done_at: '2026-12-19T09:00:00Z' }),
    { ...task('film', 'Film A', null), category: 'Recommendation' },
  ])
  render(<Today now={local('14:20')} />)
  const rows = within(await screen.findByTestId('deadlines')).getAllByRole('link')
  expect(rows.map((r) => [r.querySelector('.next7__title')?.textContent, r.querySelector('.next7__due')?.textContent])).toEqual([
    ['Test form', '2d late'], ['Test today', 'Today'], ['Test call', 'Tue 22'], ['Test visit', 'Sat 26 Dec'], ['Test dentist', 'Fri 22 Jan'],
  ])
  expect(rows[0]).toHaveAttribute('href', '#/lists/todos?item=late')
  expect(rows[0]).toHaveClass('next7__row--late')
  expect(rows[1]).toHaveClass('next7__row--today')
  for (const r of rows.slice(2)) expect(r).toHaveClass('next7__row--later')
})

test('21.12 Lists: what is left in each list, a tap opens it; no dates = no Deadlines section', async () => {
  loadGroceries.mockResolvedValue({ groups: [], items: [gItem('a', 2), gItem('b', 0), gItem('c', 1)], autoaddWeek: null, lines: [] })
  listTodos.mockResolvedValue([
    task('x', 'Test call', null),
    task('z', 'Test done', null, { done: true, done_at: '2026-12-19T09:00:00Z' }),
    { ...task('film', 'Film A', null), category: 'Recommendation' },
  ])
  render(<Today now={local('14:20')} />)
  const row = await screen.findByTestId('list-counts')
  await waitFor(() => expect(within(row).getAllByRole('link').map((l) => l.textContent)).toEqual(['1', '0', '1', '2']))
  expect(within(row).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['#/lists/todos', '#/lists/partner', '#/lists/recommendations', '#/lists/groceries'])
  expect(within(row).getByRole('link', { name: 'Groceries: 2 left' })).toBeInTheDocument()
  expect(screen.queryByTestId('deadlines')).toBeNull()
})

test('a lists loading error is shown verbatim, the rest of Today stays', async () => {
  listTodos.mockRejectedValue(new Error('relation "todo" does not exist'))
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('relation "todo" does not exist')
  expect(screen.getByRole('img', { name: 'Calories: 33%' })).toBeInTheDocument()
})

test('header says Today, no date or time', async () => {
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Today_')
  expect(screen.queryByText(/Sat 19 Dec/)).not.toBeInTheDocument()
})

test('22.12: one plain list of the open checks: no big first card, no "Then"; never calories or measurements', async () => {
  render(<Today now={local('14:20')} />)
  const rows = within(await screen.findByTestId('checks-list')).getAllByRole('link')
  expect(rows[0]).toHaveTextContent('Sunlight')
  expect(rows[0]).toHaveTextContent('by 15:00')
  expect(rows[0]).toHaveAttribute('href', '#/health/energy')
  expect(rows[1]).toHaveTextContent('Hobbies') // by time: Hobbies 19:15 before Call family 20:30
  expect(rows[2]).toHaveTextContent('Call family')
  expect(new Set(rows.map((a) => a.parentElement!.className))).toEqual(new Set(['then__row']))
  expect(screen.queryByText('Then')).toBeNull()
  expect(rows.some((a) => /kcal left|measurements/.test(a.textContent!))).toBe(false)
})

test('27.12 Hobbies on Today opens the Hobbies tab instead of a tick box, shows how many, and leaves from 40% practised', async () => {
  const ids = ['h1', 'h2', 'h3', 'h4', 'h5']
  hobbyRows.v = ids.map((id) => ({ id, title: id, icon: 'star', added_on: '2026-12-01', removed_on: null, created_at: id }))
  getDay.mockResolvedValue({ ...EMPTY_DAY, h1: true }) // 1 of 5 = 20%
  const first = render(<Today now={local('14:20')} />)
  const link = await screen.findByRole('link', { name: /Hobbies/ })
  expect(link).toHaveAttribute('href', '#/health/hobbies')
  expect(link).toHaveTextContent('1 of 5')
  expect(screen.queryByRole('button', { name: 'Mark Hobbies done' })).toBeNull()
  first.unmount()
  getDay.mockResolvedValue({ ...EMPTY_DAY, h1: true, h2: true }) // 2 of 5 = 40%
  render(<Today now={local('14:20')} />)
  await screen.findByTestId('checks-list')
  await waitFor(() => expect(screen.queryByRole('link', { name: /Hobbies/ })).toBeNull())
})

test('Today title matches the other screens: white word, blue cursor', async () => {
  render(<Today now={local('14:20')} />)
  const h = screen.getByRole('heading', { level: 1 })
  expect(h).toHaveClass('screen__title')
  expect(h.querySelector('.screen__cursor')).toHaveTextContent('_')
})

test('nothing left → "All done for now"', async () => {
  getDay.mockResolvedValue({ movement: true, sunlight: true, parents: true, friend: true, recharge: true })
  listMeals.mockResolvedValue([{ id: 'a', day: '2026-12-19', name: 'Test', kcal: 2000, eaten_at: '2026-12-19T08:00:00Z' }])
  listWeeks.mockResolvedValue([{ ...week54, waist_cm: 100, hip_cm: 105, thigh_cm: 60 }, week53])
  render(<Today now={local('14:20')} />)
  expect(await screen.findByText('All done for now')).toBeInTheDocument()
  expect(screen.queryByTestId('checks-list')).toBeNull()
})

test('data error shown verbatim', async () => {
  listWeeks.mockRejectedValue(new Error('JWT expired'))
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('JWT expired')
})

// --- saved copy first ---

const pending = () => new Promise<never>(() => {})
function savedCopy() {
  peek.day.mockReturnValue({ ...EMPTY_DAY, movement: true, friend: true })
  peek.weeks.mockReturnValue([week54, week53])
  peek.meals.mockReturnValue([{ id: 'a', day: '2026-12-19', name: 'Test', kcal: 1100, eaten_at: '2026-12-19T08:00:00Z' }])
  peek.budget.mockReturnValue({ base: 1800, changes: [] })
}

test('paints the saved copy before the server answers', () => {
  savedCopy()
  for (const f of [getDay, listWeeks, listMeals, getBudget]) f.mockReturnValue(pending())
  render(<Today now={local('14:20')} />)
  expect(screen.getByRole('img', { name: 'Life energy: 40%' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Calories: 33%' })).toBeInTheDocument()
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('a server error keeps the data and shows the alert', async () => {
  savedCopy()
  getDay.mockRejectedValue(new Error('boom'))
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(screen.getByRole('img', { name: 'Life energy: 40%' })).toBeInTheDocument()
})

test('a new day shows no ticks from yesterday', () => {
  savedCopy()
  const allDone = { movement: true, sunlight: true, parents: true, friend: true, recharge: true }
  peek.day.mockImplementation((d: string) => (d === '2026-12-19' ? allDone : { ...EMPTY_DAY }))
  getDay.mockReturnValue(pending())
  render(<Today now={new Date('2026-12-20T00:02:00+02:00')} />)
  expect(screen.getByRole('img', { name: 'Life energy: 0%' })).toBeInTheDocument()
  expect(peek.day).toHaveBeenCalledWith('2026-12-20')
})

test('left open overnight: coming back to the app shows the new day at once', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date('2026-12-19T23:58:00+02:00'))
    savedCopy()
    const allDone = { movement: true, sunlight: true, parents: true, friend: true, recharge: true }
    peek.day.mockImplementation((d: string) => (d === '2026-12-19' ? allDone : { ...EMPTY_DAY }))
    getDay.mockReturnValue(pending())
    render(<Today />)
    expect(screen.getByRole('img', { name: 'Life energy: 100%' })).toBeInTheDocument()
    vi.setSystemTime(new Date('2026-12-20T07:00:00+02:00'))
    fireEvent(document, new Event('visibilitychange'))
    expect(screen.getByRole('img', { name: 'Life energy: 0%' })).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

test('Today asks for meals once', async () => {
  render(<Today now={local('14:20')} />)
  await screen.findByRole('img', { name: 'Calories: 33%' })
  expect(listMeals).toHaveBeenCalledTimes(1)
  expect(getBudget).toHaveBeenCalledTimes(1)
})

test('a change in the lists refreshes the Lists ring', async () => {
  render(<Today now={local('14:20')} />)
  await screen.findByRole('img', { name: 'Lists: 100%' })
  listTodos.mockResolvedValue([task('x', 'Test call', '2026-12-21')])
  window.dispatchEvent(new Event('lists:changed'))
  expect(await screen.findByText('1 left')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Lists: 83%' })).toBeInTheDocument()
})

test('Today does not render its own search bar', async () => {
  render(<Today now={local('14:20')} />)
  await screen.findByRole('img', { name: 'Life energy: 40%' })
  expect(screen.queryByLabelText('Search')).toBeNull()
})

// --- tick box (3b) ---

const tickBtn = (title: string) => screen.getByRole('button', { name: `Mark ${title} done` })
async function shown() {
  render(<Today now={local('14:20')} />)
  await screen.findByTestId('checks-list')
}

test('a daily row has a tick button named "Mark {title} done"; the measurements row has none', async () => {
  await shown()
  expect(tickBtn('Call family').closest('a')).toBeNull() // never a button inside a link
  expect(screen.queryByRole('button', { name: /Log measurements/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /kcal left/ })).toBeNull()
})

test('Workout gets an arrow and no button', async () => {
  // Thu 24.12 (after F3): all 6 hand checks done, last workout Mon 21 → Workout counts.
  getDay.mockResolvedValue({ ...EMPTY_DAY, shower: true, meditation: true, sunlight: true, parents: true, friend: true, recharge: true })
  listWorkouts.mockResolvedValue([{ id: 'w', day: '2026-12-21', kind: 'routine', finished: true, exercises: [] }])
  render(<Today now={new Date('2026-12-24T14:20:00+02:00')} />)
  const w = await screen.findByTestId('checks-list')
  await waitFor(() => expect(w).toHaveTextContent('Workout'))
  expect(within(w).queryByRole('button')).toBeNull()
  expect(within(w).getByRole('link')).toHaveAttribute('href', '#/health/workouts')
})

test('one tap saves the check and the row leaves', async () => {
  await shown()
  fireEvent.click(tickBtn('Sunlight'))
  expect(setCheck.mock.calls).toEqual([['2026-12-19', 'sunlight', true]])
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark Sunlight done' })).toBeNull())
  expect(screen.getByRole('status').textContent).toBe('Sunlight done · Undo')
})

test('Undo within 5 seconds brings it back', async () => {
  await shown()
  fireEvent.click(tickBtn('Sunlight'))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  expect(setCheck).toHaveBeenLastCalledWith('2026-12-19', 'sunlight', false)
  expect(await screen.findByRole('button', { name: 'Mark Sunlight done' })).toBeInTheDocument()
  expect(screen.queryByRole('status')).toBeNull()
})

test('the Undo line leaves after 5 seconds', async () => {
  await shown()
  vi.useFakeTimers()
  fireEvent.click(tickBtn('Sunlight'))
  await act(async () => { await vi.advanceTimersByTimeAsync(4900) })
  expect(screen.getByRole('status')).toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(200) })
  expect(screen.queryByRole('status')).toBeNull()
})

test('a second tick replaces the first Undo line', async () => {
  await shown()
  fireEvent.click(tickBtn('Sunlight'))
  await new Promise((r) => setTimeout(r, 320))
  fireEvent.click(tickBtn('Call family'))
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Call family done · Undo'))
})

test('a failed save puts the row back and shows the error word for word', async () => {
  setCheck.mockRejectedValue(new Error('boom'))
  await shown()
  fireEvent.click(tickBtn('Sunlight'))
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(tickBtn('Sunlight')).toBeInTheDocument()
  expect(screen.queryByRole('status')).toBeNull()
})

test('quick double tap saves once', async () => {
  await shown()
  const box = tickBtn('Sunlight')
  fireEvent.click(box)
  fireEvent.click(box)
  expect(setCheck).toHaveBeenCalledTimes(1)
})

test('a second tap within 300 ms does not tick the row that moved up', async () => {
  await shown()
  fireEvent.click(tickBtn('Sunlight'))
  fireEvent.click(tickBtn('Call family'))
  expect(setCheck).toHaveBeenCalledTimes(1)
})

test('Lists ring slot rendered while loading', async () => {
  listTodos.mockReturnValue(new Promise(() => {})) // lists still loading
  render(<Today now={local('14:20')} />)
  await screen.findByRole('img', { name: 'Calories: 33%' })
  const ring = screen.getByRole('img', { name: 'Lists: 0%' })
  expect(ring.closest('a')).toHaveAttribute('href', '#/lists')
  expect(ring.closest('a')).toHaveTextContent('…')
  expect(screen.getByRole('img', { name: 'Measurements: 57%' }).closest('.today__rings')).toBe(ring.closest('.today__rings'))
})

test('5 rings in one row; Workouts counts days this week (Mon–Sun) toward the saved target', async () => {
  // 19.12.2026 is a Saturday: Mon 14 and Wed 16 count, Sun 13 is last week, an unfinished one does not count.
  const w = (id: string, day: string, finished = true) => ({ id, day, kind: 'routine', finished, exercises: [] })
  listWorkouts.mockResolvedValue([w('a', '2026-12-14'), w('b', '2026-12-14'), w('c', '2026-12-16'), w('d', '2026-12-13'), w('e', '2026-12-19', false)])
  render(<Today now={local('10:00')} />)
  const ring = await screen.findByRole('img', { name: 'Workouts: 50%' })
  expect(ring.closest('a')).toHaveAttribute('href', '#/health/workouts')
  expect(screen.getByText('2 of 4')).toBeInTheDocument()
  expect(document.querySelectorAll('.today__rings .ring')).toHaveLength(5)
})

// --- F2 (20.12): ring order, card order, the Measurements card ---

test('rings left to right: Life energy, Workouts, Calories, Lists, Measurements', async () => {
  render(<Today now={local('14:20')} />)
  await screen.findByRole('img', { name: /^Lists/ })
  const labels = [...document.querySelectorAll('.today__rings .ring__label')].map((e) => e.textContent)
  expect(labels).toEqual(['Life energy', 'Workouts', 'Calories', 'Lists', 'Measurements'])
})

const at = (iso: string) => new Date(`${iso}T14:20:00+02:00`)
// The week of Mon 21.12 is week 4 in the made-up data; week 3 stays incomplete and must never show.
test('Measurements card: Mon–Wed none, Thu/Fri dark, Sat/Sun yellow; never "Week N is late"', async () => {
  for (const [day, tone] of [['2026-12-21', null], ['2026-12-23', null], ['2026-12-24', 'dark'], ['2026-12-25', 'dark'], ['2026-12-26', 'warn'], ['2026-12-27', 'warn']] as const) {
    render(<Today now={at(day)} />)
    await screen.findByTestId('checks-list')
    const card = screen.queryByTestId('meas-card')
    if (tone) {
      expect(card, day).toHaveAttribute('data-tone', tone)
      expect(card).toHaveTextContent('Log measurements')
      expect(card).toHaveAttribute('href', '#/health/measurements')
    } else expect(card, day).toBeNull()
    expect(document.body).not.toHaveTextContent(/is late/)
    cleanup()
  }
})

test('a taken week shows no card, even on Sunday', async () => {
  const full = { week: 4, week_start: '2026-12-21', weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: 100, hip_cm: 105, thigh_cm: 60, body_fat: 20, updated_at: 'x' }
  listWeeks.mockResolvedValue([full, week54])
  render(<Today now={at('2026-12-27')} />)
  await screen.findByTestId('checks-list')
  expect(screen.queryByTestId('meas-card')).toBeNull()
})

test('order on the page: the checks, Lists, Deadlines, Measurements; calories docked last (22.12)', async () => {
  listTodos.mockResolvedValue([task('x', 'Test call', '2026-12-28')])
  render(<Today now={at('2026-12-26')} />)
  await screen.findByTestId('deadlines')
  const order = [...document.querySelectorAll('[data-testid="checks-list"], [data-testid="calorie-card"], [data-testid="list-counts"], [data-testid="deadlines"], [data-testid="meas-card"]')]
    .map((e) => e.getAttribute('data-testid'))
  expect(order).toEqual(['checks-list', 'list-counts', 'deadlines', 'meas-card', 'calorie-card'])
  expect(screen.getByTestId('calorie-card').closest('.cal-dock')).not.toBeNull()
})

// --- 20.12: the Calories ring counts meals logged today, out of 3 ---

const meal = (id: string) => ({ id, day: '2026-12-19', name: 'Lunch', kcal: 300, eaten_at: '2026-12-19T08:00:00Z' })

test('calories ring: no meal = 0 of 3, empty ring', async () => {
  listMeals.mockResolvedValue([])
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('img', { name: 'Calories: 0%' })).toBeInTheDocument()
  expect(screen.getByText('0 of 3')).toBeInTheDocument()
})

test('calories ring: 2 meals = 2 of 3; 4 meals = 4 of 3 with a full ring', async () => {
  listMeals.mockResolvedValue([meal('a'), meal('b')])
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('img', { name: 'Calories: 67%' })).toBeInTheDocument()
  expect(screen.getByText('2 of 3')).toBeInTheDocument()
  cleanup()
  listMeals.mockResolvedValue([meal('a'), meal('b'), meal('c'), meal('d')])
  render(<Today now={local('14:20')} />)
  expect(await screen.findByRole('img', { name: 'Calories: 100%' })).toBeInTheDocument()
  expect(screen.getByText('4 of 3')).toBeInTheDocument()
})

test('Deadlines: a special-date to-do gets a heart, a birthday one a cake, the rest the list icon (20.12)', async () => {
  const { birthdayTodoId, specialTodoId } = await import('../../friends/friends')
  const { Icon } = await import('../../ui/icons')
  const fid = 'f0000000-0000-4000-8000-000000000042'
  listTodos.mockResolvedValue([
    task(specialTodoId(fid, 'ab12', '2026-12-21'), 'Test anniversary', '2026-12-21', { friend_id: fid }),
    task(birthdayTodoId(fid, 2026), 'Test birthday', '2026-12-22', { friend_id: fid }),
    task('plain', 'Test call', '2026-12-23', { friend_id: null }),
  ])
  render(<Today now={local('14:20')} />)
  const next = await screen.findByTestId('deadlines')
  const d = (name: 'heart' | 'cake' | 'lists') => render(<Icon name={name} />).container.querySelector('path')!.getAttribute('d')
  const icons = within(next).getAllByRole('link').map((r) => r.querySelector('path')!.getAttribute('d'))
  expect(icons).toEqual([d('heart'), d('cake'), d('lists')])
})
