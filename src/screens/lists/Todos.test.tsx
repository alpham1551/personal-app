import { vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import type { Todo } from '../../data/todos'

const listTodos = vi.hoisted(() => vi.fn())
const saveTodo = vi.hoisted(() => vi.fn())
const deleteTodo = vi.hoisted(() => vi.fn())
const peekTodos = vi.hoisted(() => vi.fn())
vi.mock('../../data/todos', () => ({ listTodos, saveTodo, deleteTodo, peekTodos }))
// 21.12: the 4th list's count (Groceries itself is tested in Groceries.test and Lists.test).
vi.mock('../../data/groceries', () => ({ peekGroceries: () => null, loadGroceries: () => Promise.resolve({ groups: [], items: [], lines: [], autoaddWeek: null }) }))
// 20.12: friends linked to to-dos; made-up person.
const FRIEND = { id: 'f0000000-0000-4000-8000-000000000001', name: 'Test Ana Pop', nickname: null, birth_day: null, birth_month: null, birth_year: null,
  bday_task_year: null, city: null, circle: null, closeness: null, know_from: null, work: [], likes: [], dislikes: [], gifts: [], family: null,
  address: null, email: null, phone: null, notes: null, sheet_row: null, created_at: '2026-12-01T10:00:00.000Z',
  together_since: null, details: [], special_dates: [], moments: [] }
const runBirthdays = vi.hoisted(() => vi.fn())
const listFriends = vi.hoisted(() => vi.fn())
const peekFriends = vi.hoisted(() => vi.fn())
vi.mock('../../data/friends', () => ({
  FRIENDS_CHANGED: 'friends:changed', peekFriends, listFriends, runBirthdays,
}))
vi.mock('../../data/settings', async (importOriginal) => {
  // Made-up partner list label.
  const real = await importOriginal<typeof import('../../data/settings')>()
  const s = { ...real.EMPTY_SETTINGS, partner_list_label: 'Test Partner' }
  return { ...real, peekSettings: () => s, loadSettings: () => Promise.resolve(s) }
})
import { Todos } from './Todos'
import { Icon } from '../../ui/icons'
import { birthdayTodoId, specialTodoId } from '../../friends/friends'

// Made-up to-dos. "Now" = Sat 19.12.2026 14:00 Bucharest.
const NOW = new Date('2026-12-19T12:00:00Z')
const td = (id: string, title: string, p: Partial<Todo> = {}): Todo => ({
  id, title, category: 'Task', due: null, done: false, done_at: null, friend_id: null, created_at: '2026-12-10T10:00:00.000Z', ...p,
})
const data = () => [
  td('late', 'Test form', { due: '2026-12-17' }),
  td('soon', 'Test call', { due: '2026-12-21' }),
  td('far', 'Test dentist', { due: '2026-12-30' }),
  td('film', 'Film A', { category: 'Recommendation', friend_id: 'f0000000-0000-4000-8000-000000000001' }),
  td('book', 'Book A', { category: 'Recommendation', done: true, done_at: '2026-12-18T09:00:00.000Z' }),
  td('tip', 'Tip A', { category: 'Recommendation' }),
]

beforeEach(() => {
  listTodos.mockReset().mockResolvedValue(data())
  peekTodos.mockReset().mockReturnValue(null)
  saveTodo.mockReset().mockResolvedValue('saved')
  deleteTodo.mockReset().mockResolvedValue('saved')
  runBirthdays.mockReset().mockResolvedValue(undefined)
  listFriends.mockReset().mockResolvedValue([FRIEND])
  peekFriends.mockReset().mockReturnValue(null)
})
afterEach(() => vi.useRealTimers())

async function show(params: Record<string, string> = {}) {
  render(<Todos params={params} now={NOW} />)
  if (params.item) await waitFor(() => expect(document.querySelector('.todo-row')).not.toBeNull())
  else await screen.findByText('Test form')
}
/** 21.12: no "All" filter; the screen opens on Tasks. Tap a filter chip to see another list. */
const showList = (name: 'Tasks' | 'Test Partner' | 'Recommendations') =>
  fireEvent.click(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: new RegExp(`^${name}`) }))
const addInput = () => screen.getByLabelText('Add a to-do') as HTMLInputElement
/** 20.12: a row = checkbox + body button (id todo-<id>); `body` is what a tap hits, `row` the coloured wrapper. */
const body = (title: string) => {
  const xs = screen.getAllByRole('button', { name: new RegExp(title) }).filter((b) => b.classList.contains('todo-row__body'))
  if (xs.length !== 1) throw new Error(`${xs.length} rows named ${title}`)
  return xs[0]
}
const row = (title: string) => body(title).closest('.todo-row') as HTMLElement
const box = (title: string) => screen.getByRole('button', { name: `Tick off ${title}` })
const archiveToggle = () => screen.getByRole('button', { name: /^Archive · \d+/ })
const inList = (title: string) => screen.queryAllByText(title).some((el) => !el.closest('.arch'))
const type = (v: string) => fireEvent.input(addInput(), { target: { value: v } })
/** The add bar is a form: the keyboard's Enter / Go submits it (Android keyboards may send no Enter key event). */
const enter = () => fireEvent.submit(addInput().closest('form') as HTMLFormElement)
test('3 categories: Tasks, partner list (label from settings), Recommendations; every filter shows its count', async () => {
  await show()
  const rings = screen.getByTestId('todo-rings')
  expect(within(rings).getAllByRole('button').map((b) => b.querySelector('.ring__label')?.textContent)).toEqual(['Tasks', 'Test Partner', 'Recommendations', 'Groceries'])
  const filter = screen.getByRole('group', { name: 'Show' })
  // Filters count items left; Book A is ticked, so it is in the archive (20.12).
  await waitFor(() => expect(within(filter).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(
    ['Tasks, 3 left, edit name and icon', 'Test Partner, 0 left', 'Recommendations, 2 left', 'Groceries, 0 left']))
  // 26.12: the circles are the only list buttons; the icon + count row under the add bar is gone.
  expect(screen.getAllByRole('button', { name: /^Recommendations/ })).toHaveLength(1)
  expect(within(rings).getAllByRole('button').map((b) => b.querySelector('.ring__sub')?.textContent)).toEqual(['3 left', '0 left', '2 left', '0 left'])
  // Ring = 5 ÷ (5 + left): 3 left = 63%, 0 left = 100%, 2 left = 71%.
  expect(within(rings).getAllByRole('img').map((i) => i.getAttribute('aria-label'))).toEqual(['Tasks: 63%', 'Test Partner: 100%', 'Recommendations: 71%', 'Groceries: 100%'])
  // 21.12: no "All" filter; it opens on Tasks, with Tasks pressed.
  expect(within(filter).queryByRole('button', { name: /^All/ })).toBeNull()
  expect(within(filter).getByRole('button', { name: /^Tasks/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Tasks'])
  expect(document.body.textContent).not.toMatch(/other/i)
})

test('all ticked: the list says so and points to the archive; no to-dos total on top (22.12)', async () => {
  listTodos.mockResolvedValue([td('x', 'Test only', { done: true, done_at: '2026-12-19T10:00:00.000Z' })])
  render(<Todos now={NOW} />)
  expect(await screen.findByText('Nothing left. Ticked items are in the archive below.')).toBeInTheDocument()
  expect(document.querySelector('.groc-head')).toBeNull()
})

test('26.12: Enter saves straight into the open list, with no question; the bar stays ready for the next one', async () => {
  await show()
  expect(addInput()).toHaveAttribute('placeholder', 'Add to Tasks')
  addInput().focus()
  type('  Test   plumber ')
  enter()
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(1))
  const t = saveTodo.mock.calls[0][0]
  expect(t).toMatchObject({ title: 'Test plumber', category: 'Task', due: null, done: false, done_at: null })
  expect(t.id).toMatch(/^[0-9a-f-]{36}$/)
  expect(await screen.findByRole('status')).toHaveTextContent(/^Added to Tasks$/)
  expect(addInput().value).toBe('')
  expect(document.activeElement).toBe(addInput())
  showList('Recommendations')
  expect(addInput()).toHaveAttribute('placeholder', 'Add to Recommendations')
  type('Film B')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(2))
  expect(saveTodo.mock.calls[1][0]).toMatchObject({ title: 'Film B', category: 'Recommendation', due: null })
  expect(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: /^Recommendations/ })).toHaveAttribute('aria-pressed', 'true')
  expect(within(screen.getByRole('heading', { name: 'Recommendations' }).closest('section') as HTMLElement).getByText('Film B')).toBeInTheDocument()
})

const dateBox = () => document.querySelector('.add-date') as HTMLElement

test('27.12: a date typed in the text shows under the bar; Enter saves it as the date, without its words, on any list', async () => {
  await show()
  showList('Test Partner')
  type('Test trip tomorrow')
  expect(dateBox()).toHaveTextContent('Tomorrow · Sun 20 Dec 2026')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ title: 'Test trip', category: 'Partner', due: '2026-12-20' })))
  expect(await screen.findByRole('status')).toHaveTextContent(/^Added to Test Partner conversations · Tomorrow$/)
  expect(row('Test trip')).toHaveTextContent('Sun 20 Dec 2026')
  expect(dateBox()).toBeEmptyDOMElement()
  // The next one starts with no date.
  type('Test other')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Test other', due: null })))
})

const blue = () => document.querySelector('.date-text mark')?.textContent

test('27.12: the date stays in the text, marked blue; changing the blue words changes the date', async () => {
  await show()
  type('Test call tomorrow at noon')
  expect(addInput().value).toBe('Test call tomorrow at noon')
  expect(blue()).toBe('tomorrow')
  type('Test call today at noon')
  expect(blue()).toBe('today')
  expect(dateBox()).toHaveTextContent('Today · Sat 19 Dec 2026')
  type('Test call 24 dec at noon')
  expect(blue()).toBe('24 dec')
  type('Test call 26 dec at noon')
  expect(dateBox()).toHaveTextContent('Sat 26 Dec 2026')
  type('Test call at noon')
  expect(blue()).toBeUndefined()
  type('Test call 26 dec at noon')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ title: 'Test call at noon', due: '2026-12-26' })))
})

test('27.12: a half-typed "tom" is only a guess: Tab or a tap finishes the word, Enter alone leaves the text as typed', async () => {
  await show()
  type('Test tom')
  expect(blue()).toBeUndefined()
  expect(within(dateBox()).getByRole('button')).toHaveTextContent('Tomorrow · Sun 20 Dec 2026')
  expect(fireEvent.keyDown(addInput(), { key: 'Tab' })).toBe(false) // focus stays in the bar
  expect(addInput().value).toBe('Test tomorrow ')
  expect(blue()).toBe('tomorrow')
  expect(document.activeElement).toBe(addInput())
  expect(fireEvent.keyDown(addInput(), { key: 'Tab' })).toBe(true) // nothing left to finish: Tab moves on
  type('Test 24 de')
  fireEvent.click(within(dateBox()).getByRole('button'))
  expect(addInput().value).toBe('Test 24 december ')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Test', due: '2026-12-24' })))
  type('Call Tom')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Call Tom', due: null })))
})

test('27.12: × keeps the words as plain text; a date alone saves nothing and stays', async () => {
  await show()
  type('Film The Day After Tomorrow')
  fireEvent.click(within(dateBox()).getByRole('button', { name: 'Not a date, keep it as text' }))
  expect(dateBox()).toBeEmptyDOMElement()
  expect(blue()).toBeUndefined()
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Film The Day After Tomorrow', due: null })))
  type('today')
  enter()
  expect(saveTodo).toHaveBeenCalledTimes(1)
  expect(addInput().value).toBe('today')
  expect(screen.getByRole('status')).toHaveTextContent('Add what to do on that day')
})

test('27.12: a refused save puts the text back as typed, date included', async () => {
  await show()
  saveTodo.mockRejectedValue(new Error('Test refusal'))
  type('Test trip tomorrow')
  enter()
  expect(await screen.findByRole('alert')).toHaveTextContent('Test refusal')
  expect(addInput().value).toBe('Test trip tomorrow')
  expect(blue()).toBe('tomorrow')
})

test('27.12: a date typed in the edit sheet works the same: blue in the title, sets the date, leaves on Save', async () => {
  await show()
  fireEvent.click(body('Test dentist'))
  const dialog = await screen.findByRole('dialog')
  const title = within(dialog).getByLabelText('Title') as HTMLInputElement
  const mark = () => dialog.querySelector('mark')?.textContent
  const pressed = () => [...dialog.querySelectorAll('.todo-form__quick [aria-pressed=true]')].map((b) => b.textContent)
  expect(pressed()).toEqual(['Wed 30 Dec'])
  const edit = (v: string) => fireEvent.input(title, { target: { value: v } })
  edit('Test dentist tom')
  expect(fireEvent.keyDown(title, { key: 'Tab' })).toBe(false)
  expect(title.value).toBe('Test dentist tomorrow ')
  expect(mark()).toBe('tomorrow')
  expect(pressed()).toEqual(['Tomorrow'])
  edit('Test dentist 24 dec')
  expect(mark()).toBe('24 dec')
  expect(dialog.querySelector('.todo-form__typed')).toHaveTextContent('Thu 24 Dec 2026')
  expect(pressed()).toEqual([])
  // A date button wins; the typed words leave.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Today' }))
  expect(title.value).toBe('Test dentist')
  expect(pressed()).toEqual(['Today'])
  edit('Test dentist 24 dec')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'far', title: 'Test dentist', due: '2026-12-24' })))
})

test('27.12: date words a saved title already had stay text in the edit sheet; × works there too', async () => {
  listTodos.mockResolvedValue([...data(), td('day', 'Film The Day After Tomorrow')])
  await show()
  fireEvent.click(body('Film The Day After Tomorrow'))
  const dialog = await screen.findByRole('dialog')
  const title = within(dialog).getByLabelText('Title')
  expect(dialog.querySelector('mark')).toBeNull()
  fireEvent.input(title, { target: { value: 'Film The Day After Tomorrow 24 dec' } })
  expect(dialog.querySelector('mark')).toHaveTextContent('24 dec')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Not a date, keep it as text' }))
  expect(dialog.querySelector('mark')).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'day', title: 'Film The Day After Tomorrow 24 dec', due: null })))
})

test('Enter on an empty bar saves nothing', async () => {
  await show()
  type('   ')
  enter()
  expect(saveTodo).not.toHaveBeenCalled()
})

test('Enter reads the field itself, even when the last keystroke has not reached the screen yet', async () => {
  await show()
  addInput().value = 'Test visa' // no input event: like an Android keyboard still composing the word
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ title: 'Test visa', category: 'Task' })))
  await waitFor(() => expect(addInput().value).toBe(''))
})

test('the checkbox ticks it off without opening the sheet: the row leaves the list at once, Undo puts it back (20.12)', async () => {
  await show()
  showList('Recommendations')
  fireEvent.click(box('Film A'))
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(1))
  expect(saveTodo.mock.calls[0][0]).toMatchObject({ id: 'film', done: true, done_at: NOW.toISOString() })
  expect(inList('Film A')).toBe(false)
  expect(screen.getByRole('status')).toHaveTextContent(/^Done · Undo$/)
  expect(archiveToggle()).toHaveTextContent('Archive · 2')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(2))
  expect(saveTodo.mock.calls[1][0]).toMatchObject({ id: 'film', done: false, done_at: null })
  expect(inList('Film A')).toBe(true)
  expect(archiveToggle()).toHaveTextContent('Archive · 1')
})

test('a tap on the row opens the edit sheet and does not tick it (20.12)', async () => {
  await show()
  showList('Recommendations')
  fireEvent.click(body('Film A'))
  const dialog = await screen.findByRole('dialog')
  expect((within(dialog).getByLabelText('Title') as HTMLInputElement).value).toBe('Film A')
  expect(saveTodo).not.toHaveBeenCalled()
  expect(inList('Film A')).toBe(true)
})

test('archive: collapsed at the very bottom with its count; open = 3 sections by tick time, crossed out, "ticked …"', async () => {
  listTodos.mockResolvedValue([
    ...data(),
    td('dy', 'Test visa', { done: true, done_at: '2026-12-19T09:00:00.000Z' }),
    td('wk', 'Test passport', { done: true, done_at: '2026-12-15T09:00:00.000Z', due: '2026-12-01' }),
    td('mo', 'Book B', { category: 'Recommendation', done: true, done_at: '2026-12-01T09:00:00.000Z' }),
    td('gone', 'Test expired', { done: true, done_at: '2026-11-18T10:00:00.000Z' }), // 31 days ago: deleted for good
  ])
  await show()
  showList('Recommendations')
  const toggle = archiveToggle()
  expect(toggle).toHaveTextContent('Archive · 2')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText('Book B')).toBeNull()
  // Last thing on the screen: after every group.
  const groupsEnd = [...document.querySelectorAll('.todo-group')].at(-1)!
  expect(groupsEnd.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  fireEvent.click(toggle)
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Last 24 hours0', 'Last 7 days1', 'Last month1'])
  const item = (title: string) => screen.getByText(title).closest('li') as HTMLElement
  expect(item('Book A')).toHaveTextContent('ticked Fri 18 Dec 2026')
  expect(item('Book B')).toHaveTextContent('ticked Tue 1 Dec 2026')
  expect(screen.getByText('Book A')).toHaveClass('arch__name')
  // The only action is the checkbox: untick.
  expect(within(item('Book A')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Untick Book A'])
  // The Tasks archive: its own items only; the one ticked 31 days ago is gone for good.
  showList('Tasks')
  expect(archiveToggle()).toHaveTextContent('Archive · 2')
  if (archiveToggle().getAttribute('aria-expanded') === 'false') fireEvent.click(archiveToggle())
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Last 24 hours1', 'Last 7 days1', 'Last month0'])
  expect(item('Test visa')).toHaveTextContent('ticked 3 h ago')
  expect(item('Test passport')).toHaveTextContent('ticked Tue 15 Dec 2026')
  expect(item('Test passport')).not.toHaveTextContent('late')
  expect(screen.queryByText('Test expired')).toBeNull()
})

test('archive: untick puts it back in its list', async () => {
  await show()
  showList('Recommendations')
  fireEvent.click(archiveToggle())
  fireEvent.click(screen.getByRole('button', { name: 'Untick Book A' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'book', done: false, done_at: null })))
  expect(inList('Book A')).toBe(true)
  expect(archiveToggle()).toHaveTextContent('Archive · 0')
  expect(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: /^Recommendations/ })).toHaveAccessibleName('Recommendations, 3 left, edit name and icon')
})

test('archive follows the filter chip', async () => {
  listTodos.mockResolvedValue([...data(), td('t9', 'Test old task', { done: true, done_at: '2026-12-18T09:00:00.000Z' })])
  await show()
  expect(archiveToggle()).toHaveTextContent('Archive · 1') // Tasks
  showList('Recommendations')
  expect(archiveToggle()).toHaveTextContent('Archive · 1')
  showList('Test Partner')
  expect(archiveToggle()).toHaveTextContent('Archive · 0')
})

test('27.12: a dated Recommendation shows its date and can be late, as on Tasks', async () => {
  listTodos.mockResolvedValue([...data(), td('od', 'Film old date', { category: 'Recommendation', due: '2026-12-17' })])
  await show()
  showList('Recommendations')
  expect(row('Film old date')).toHaveAttribute('data-status', 'late')
  expect(row('Film old date')).toHaveTextContent('Thu 17 Dec 2026')
  expect(row('Film old date')).toHaveTextContent('2d late')
})

test('27.12: late card is red, due today yellow, tomorrow or later blue, no date dark', async () => {
  await show()
  expect(row('Test form')).toHaveAttribute('data-status', 'late')
  expect(row('Test form')).toHaveTextContent('2d late')
  expect(row('Test call')).toHaveAttribute('data-status', 'later')
  expect(row('Test dentist')).toHaveAttribute('data-status', 'later')
  type('Test now today')
  enter()
  expect(row('Test now')).toHaveAttribute('data-status', 'today')
  type('Test undated')
  enter()
  expect(row('Test undated')).toHaveAttribute('data-status', 'calm')
  expect(inList('Book A')).toBe(false) // ticked: in the archive
})

test('tapping a ring filters', async () => {
  await show()
  fireEvent.click(within(screen.getByTestId('todo-rings')).getAllByRole('button')[2])
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Recommendations'])
  showList('Tasks')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Tasks'])
})

test('tap opens the edit sheet; delete removes it', async () => {
  await show()
  showList('Recommendations')
  fireEvent.click(body('Tip A'))
  const dialog = await screen.findByRole('dialog')
  expect(saveTodo).not.toHaveBeenCalled()
  expect((within(dialog).getByLabelText('Title') as HTMLInputElement).value).toBe('Tip A')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(deleteTodo).toHaveBeenCalledWith('tip'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByText('Tip A')).toBeNull()
})

test('right-click opens the sheet; edit title, category and date', async () => {
  await show()
  fireEvent.contextMenu(body('Test dentist'))
  const dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Title'), { target: { value: 'Test dentist 2' } })
  // 21.12: four quick choices; the saved 30 Dec is none of them, so it keeps its own chip, pressed.
  const dates = within(dialog).getByRole('group', { name: 'Date' })
  expect(within(dates).getAllByRole('button').map((x) => x.textContent)).toEqual(['No date', 'Today', 'Tomorrow', 'In 7 days', 'Wed 30 Dec'])
  expect(within(dates).getByRole('button', { name: 'Wed 30 Dec' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(within(dates).getByRole('button', { name: 'In 7 days' }))
  expect(within(dates).getByRole('button', { name: 'Wed 30 Dec' })).toHaveAttribute('aria-pressed', 'false')
  // 21.12: tasks have no Friend field.
  expect(within(dialog).queryByLabelText('Friend')).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'far', title: 'Test dentist 2', due: '2026-12-26', category: 'Task', friend_id: null })))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(row('Test dentist 2')).toBeInTheDocument()
  fireEvent.contextMenu(body('Test dentist 2'))
  const d2 = await screen.findByRole('dialog')
  fireEvent.click(within(d2).getByRole('button', { name: 'Recommendations' }))
  fireEvent.click(within(d2).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveTodo).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'far', category: 'Recommendation', due: '2026-12-26' }))) // 27.12: the date moves along
})

test('a film from a friend says who it is from; birthdays run before the list loads (20.12)', async () => {
  await show()
  showList('Recommendations')
  expect(runBirthdays).toHaveBeenCalledWith('2026-12-19')
  await waitFor(() => expect(row('Film A')).toHaveTextContent('from Test'))
})

test('Escape closes the sheet', async () => {
  await show()
  showList('Recommendations')
  fireEvent.contextMenu(body('Film A'))
  await screen.findByRole('dialog')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('server error shown word for word', async () => {
  saveTodo.mockRejectedValue(new Error('new row for relation "todo" violates check constraint "todo_title_check"'))
  await show()
  showList('Recommendations')
  fireEvent.click(box('Film A'))
  expect(await screen.findByRole('alert')).toHaveTextContent('new row for relation "todo" violates check constraint "todo_title_check"')
  expect(inList('Film A')).toBe(true) // back in the list
})

test('params.add focuses the add bar', async () => {
  await show({ add: '1' })
  await waitFor(() => expect(document.activeElement).toBe(addInput()))
})

test('the add bar has no + icon (F1, 20.12)', async () => {
  await show()
  expect(addInput().closest('form')!.querySelector('svg')).toBeNull()
})

test('params.item scrolls to that to-do', async () => {
  const spy = vi.fn()
  Element.prototype.scrollIntoView = spy
  await show({ item: 'tip' })
  await waitFor(() => expect(spy).toHaveBeenCalled())
  expect(row('Tip A')).toHaveClass('is-found')
})

// --- saved copy first ---

test('paints the saved to-dos before the server answers', () => {
  peekTodos.mockReturnValue(data())
  listTodos.mockReturnValue(new Promise(() => {}))
  render(<Todos now={NOW} />)
  expect(screen.getByText('Test form')).toBeInTheDocument()
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('a server error keeps the to-dos and shows the alert', async () => {
  peekTodos.mockReturnValue(data())
  listTodos.mockRejectedValue(new Error('boom'))
  render(<Todos now={NOW} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(screen.getByText('Test form')).toBeInTheDocument()
})

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

test('tick then a quick Undo keeps the last state', async () => {
  await show()
  showList('Recommendations')
  const first = deferred<string>()
  saveTodo.mockImplementationOnce(() => first.promise)
  fireEvent.click(box('Film A'))
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  // The second save waits for the first, so the server gets them in order.
  await new Promise((r) => setTimeout(r, 0))
  expect(saveTodo).toHaveBeenCalledTimes(1)
  expect(saveTodo.mock.calls[0][0]).toMatchObject({ id: 'film', done: true })
  // A reload while the saves are in flight returns the ticked server row; the screen keeps the newest state.
  listTodos.mockResolvedValue(data().map((t) => (t.id === 'film' ? { ...t, done: true, done_at: NOW.toISOString() } : t)))
  act(() => { window.dispatchEvent(new Event('lists:changed')) })
  await new Promise((r) => setTimeout(r, 0))
  expect(inList('Film A')).toBe(true)
  first.resolve('saved')
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(2))
  expect(saveTodo.mock.calls[1][0]).toMatchObject({ id: 'film', done: false, done_at: null })
  expect(inList('Film A')).toBe(true)
})

test('older to-do load does not overwrite newer', async () => {
  await show()
  const old = deferred<Todo[]>()
  listTodos.mockImplementationOnce(() => old.promise)
  act(() => { window.dispatchEvent(new Event('lists:changed')) })
  listTodos.mockResolvedValueOnce([...data(), td('new', 'Test newer')])
  act(() => { window.dispatchEvent(new Event('lists:changed')) })
  await screen.findByText('Test newer')
  await act(async () => { old.resolve(data()) })
  await new Promise((r) => setTimeout(r, 0))
  expect(screen.getByText('Test newer')).toBeInTheDocument()
})

test('focus goes to the add bar after deleting a to-do', async () => {
  await show()
  showList('Recommendations')
  fireEvent.contextMenu(body('Tip A'))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(addInput()))
})

test('a link to a ticked to-do (search, Friend profile) opens the archive and outlines that row; an expired one shows nothing', async () => {
  const old = td('old', 'Book old', { category: 'Recommendation', done: true, done_at: '2026-10-01T09:00:00.000Z' })
  listTodos.mockResolvedValue([...data(), old])
  Element.prototype.scrollIntoView = vi.fn()
  const { unmount } = render(<Todos params={{ item: 'old' }} now={NOW} />)
  await screen.findByText('Film A')
  expect(screen.queryByText('Book old')).toBeNull() // ticked over 30 days ago: gone
  expect(archiveToggle()).toHaveAttribute('aria-expanded', 'false')
  unmount()
  await show({ item: 'book' })
  expect(archiveToggle()).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(screen.getByText('Book A').closest('li')).toHaveClass('is-found'))
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
})

test('a ticked birthday to-do keeps its cake in the archive', async () => {
  const pathOf = (name: 'cake') => {
    const { container, unmount } = render(<Icon name={name} />)
    const d = container.querySelector('path')!.getAttribute('d')
    unmount()
    return d
  }
  const cake = pathOf('cake')
  const bdId = birthdayTodoId(FRIEND.id, 2026)
  listTodos.mockResolvedValue([...data(), td(bdId, 'Test birthday · Test', { due: '2026-12-18', friend_id: FRIEND.id, done: true, done_at: '2026-12-18T09:00:00.000Z' })])
  await show()
  fireEvent.click(archiveToggle())
  expect(screen.getByText('Test birthday · Test').closest('li')!.querySelector('.todo-row__icon path')!.getAttribute('d')).toBe(cake)
})

const swipeOpen = (el: HTMLElement) => {
  const sw = el.closest('[data-testid="swipe-row"]') as HTMLElement
  fireEvent.pointerDown(sw, { button: 0, clientX: 300, clientY: 10, pointerId: 1 })
  fireEvent.pointerMove(sw, { clientX: 200, clientY: 12, pointerId: 1 })
  fireEvent.pointerUp(sw, { clientX: 200, clientY: 12, pointerId: 1 })
}

test('F7 swipe a to-do: Trash deletes it, Undo saves it back; Edit opens its sheet', async () => {
  await show()
  showList('Recommendations')
  swipeOpen(screen.getByText('Film A'))
  fireEvent.click(screen.getByRole('button', { name: 'Trash Film A' }))
  await waitFor(() => expect(deleteTodo).toHaveBeenCalledWith('film'))
  expect(screen.queryByText('Film A')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'film', title: 'Film A' })))
  swipeOpen(await screen.findByText('Film A'))
  fireEvent.click(screen.getByRole('button', { name: 'Edit Film A' }))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

// --- Partner list; made-up people and label ---

const PARTNER_F = { ...FRIEND, id: 'f0000000-0000-4000-8000-000000000002', name: 'Test Elena Lup', circle: 'Partner' }

test('partner list: its own filter, ring and group', async () => {
  listTodos.mockResolvedValue([...data(), td('gf', 'Test trip idea', { category: 'Partner' })])
  await show()
  fireEvent.click(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: 'Test Partner, 1 left' }))
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Test Partner conversations'])
  expect(screen.getByText('1 to go')).toBeInTheDocument()
  expect(row('Test trip idea')).toHaveTextContent('Test Partner')
  // From another list, its ring opens it (25.12: the open list's own ring opens Edit list instead).
  showList('Tasks')
  fireEvent.click(within(screen.getByTestId('todo-rings')).getAllByRole('button')[1])
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Test Partner conversations'])
})

test('a new partner-list item links to the one Partner friend', async () => {
  listFriends.mockResolvedValue([FRIEND, PARTNER_F])
  await show()
  await waitFor(() => expect(listFriends).toHaveBeenCalled())
  await act(async () => {})
  showList('Test Partner')
  type('Test where to live')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(1))
  expect(saveTodo.mock.calls[0][0]).toMatchObject({ title: 'Test where to live', category: 'Partner', due: null, friend_id: PARTNER_F.id })
  expect(await screen.findByRole('status')).toHaveTextContent(/^Added to Test Partner conversations$/)
  expect(row('Test where to live')).toHaveTextContent('with Test')
})

test('the device copy of friends is used first for the partner link', async () => {
  peekFriends.mockReturnValue([PARTNER_F])
  listFriends.mockReturnValue(new Promise(() => {}))
  await show()
  showList('Test Partner')
  type('Test holiday')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(1))
  expect(saveTodo.mock.calls[0][0].friend_id).toBe(PARTNER_F.id)
})

test('no link when there is no Partner or more than one; other categories never link', async () => {
  listFriends.mockResolvedValue([FRIEND, PARTNER_F, { ...PARTNER_F, id: 'f0000000-0000-4000-8000-000000000003', name: 'Test Second' }])
  await show()
  await waitFor(() => expect(listFriends).toHaveBeenCalled())
  await act(async () => {})
  showList('Test Partner')
  type('Test topic')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(1))
  expect(saveTodo.mock.calls[0][0]).toMatchObject({ category: 'Partner', friend_id: null })
  showList('Recommendations')
  type('Test film')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(2))
  expect(saveTodo.mock.calls[1][0].friend_id).toBeNull()
})

test('edit sheet: switching to the partner list with no friend picks the Partner; a chosen friend is kept', async () => {
  listFriends.mockResolvedValue([FRIEND, PARTNER_F])
  await show()
  showList('Recommendations')
  fireEvent.contextMenu(body('Tip A'))
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findByRole('option', { name: 'Test Elena Lup' })
  expect(within(dialog).getByLabelText('Friend')).toHaveValue('')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Test Partner' }))
  expect(within(dialog).getByLabelText('Friend')).toHaveValue(PARTNER_F.id)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'tip', category: 'Partner', due: null, friend_id: PARTNER_F.id })))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  // Film A is from Test Ana Pop: switching keeps her.
  fireEvent.contextMenu(body('Film A'))
  const d2 = await screen.findByRole('dialog')
  await within(d2).findByRole('option', { name: 'Test Elena Lup' })
  fireEvent.click(within(d2).getByRole('button', { name: 'Test Partner' }))
  expect(within(d2).getByLabelText('Friend')).toHaveValue(FRIEND.id)
})

test('edit sheet: a mis-tap on the partner list is taken back when switching away; a friend the user picks stays', async () => {
  listFriends.mockResolvedValue([FRIEND, PARTNER_F])
  await show()
  fireEvent.contextMenu(body('Test call'))
  const dialog = await screen.findByRole('dialog')
  const seg = within(dialog).getByRole('group', { name: 'Category' })
  // A task shows no Friend field (21.12): wait for the friends on another list.
  fireEvent.click(within(seg).getByRole('button', { name: 'Recommendations' }))
  await within(dialog).findByRole('option', { name: 'Test Elena Lup' })
  fireEvent.click(within(seg).getByRole('button', { name: 'Test Partner' }))
  expect(within(dialog).getByLabelText('Friend')).toHaveValue(PARTNER_F.id)
  fireEvent.click(within(seg).getByRole('button', { name: 'Tasks' }))
  expect(within(dialog).queryByLabelText('Friend')).toBeNull() // tasks: no Friend field (21.12)
  fireEvent.click(within(seg).getByRole('button', { name: 'Recommendations' }))
  expect(within(dialog).getByLabelText('Friend')).toHaveValue('') // the auto-picked partner was taken back
  // Picked by hand: switching away keeps it.
  fireEvent.click(within(seg).getByRole('button', { name: 'Test Partner' }))
  fireEvent.change(within(dialog).getByLabelText('Friend'), { target: { value: PARTNER_F.id } })
  fireEvent.click(within(seg).getByRole('button', { name: 'Recommendations' }))
  expect(within(dialog).getByLabelText('Friend')).toHaveValue(PARTNER_F.id)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ id: 'soon', category: 'Recommendation', friend_id: PARTNER_F.id })))
})

test('a partner typed in another case still links (review 20.12)', async () => {
  listFriends.mockResolvedValue([FRIEND, { ...PARTNER_F, circle: ' partner ' }])
  await show()
  await waitFor(() => expect(listFriends).toHaveBeenCalled())
  await act(async () => {})
  showList('Test Partner')
  type('Test question')
  enter()
  await waitFor(() => expect(saveTodo).toHaveBeenCalledTimes(1))
  expect(saveTodo.mock.calls[0][0]).toMatchObject({ category: 'Partner', friend_id: PARTNER_F.id })
})

test('special-date to-dos show a heart, birthday to-dos a cake (20.12)', async () => {
  const pathOf = (name: 'heart' | 'cake' | 'check') => {
    const { container, unmount } = render(<Icon name={name} />)
    const d = container.querySelector('path')!.getAttribute('d')
    unmount()
    return d
  }
  const heart = pathOf('heart'), cake = pathOf('cake'), tick = pathOf('check')
  const sdId = specialTodoId(FRIEND.id, 'a1b2', '2026-12-22')
  const bdId = birthdayTodoId(FRIEND.id, 2026)
  listTodos.mockResolvedValue([
    ...data(),
    td(sdId, 'Test first date · Test', { due: '2026-12-22', friend_id: FRIEND.id }),
    td(bdId, 'Test birthday · Test', { due: '2026-12-23', friend_id: FRIEND.id }),
  ])
  await show()
  const iconOf = (title: string) => row(title).querySelector('.todo-row__icon path')!.getAttribute('d')
  expect(iconOf('Test first date')).toBe(heart)
  expect(iconOf('Test birthday')).toBe(cake)
  expect(iconOf('Test call')).toBe(tick) // 21.12: tasks show a tick
})

