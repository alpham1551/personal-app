import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { friend } from '../../test/friendFixture'

// Made-up people. Today is fixed to Sun 20.12.2026.
const ana = friend({ name: 'Test Ana Pop (Ani)', nickname: 'Ani', city: 'Brașov', circle: 'Hometown', closeness: 'Close friend',
  birth_day: 24, birth_month: 12, likes: ['Tiramisu', 'Chess'], dislikes: ['Loud bars'], work: ['Programmer'], notes: 'Has a cat' })
const bob = friend({ name: 'Test Bob Ionescu', city: 'Berlin', circle: 'Volunteers' })
const cia = friend({ name: 'Test Cia Marin', circle: 'Hometown' })

const listFriends = vi.hoisted(() => vi.fn())
const saveFriend = vi.hoisted(() => vi.fn())
const deleteFriend = vi.hoisted(() => vi.fn())
const patchFriend = vi.hoisted(() => vi.fn())
vi.mock('../../data/friends', () => ({
  FRIENDS_CHANGED: 'friends:changed', peekFriends: () => null, listFriends, saveFriend, deleteFriend, patchFriend,
  newFriend: (name: string) => ({ ...cia, id: 'f0000000-0000-4000-8000-0000000000ff', name }),
}))
vi.mock('../../data/groups', () => ({ GROUPS_CHANGED: 'groups:changed', peekGroups: () => null, listGroups: async () => [] }))
const listTodos = vi.hoisted(() => vi.fn())
const saveTodo = vi.hoisted(() => vi.fn())
const deleteTodo = vi.hoisted(() => vi.fn())
vi.mock('../../data/todos', () => ({ peekTodos: () => null, listTodos, saveTodo, deleteTodo }))
// Settings come from the device copy only (no server in tests).
vi.mock('../../data/settings', async (original) => {
  const real = await original<typeof import('../../data/settings')>()
  return { ...real, loadSettings: () => Promise.resolve(real.peekSettings()) }
})
import { Friends } from './Friends'

// Made-up settings.
const SETTINGS = { partner_list_label: 'Test Partner', volunteer_circle: 'Test Circle', city_rules: [{ match: 'Test Club', city: 'Testville' }] }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
  listFriends.mockReset().mockResolvedValue([ana, bob, cia])
  saveFriend.mockReset().mockResolvedValue('saved')
  deleteFriend.mockReset().mockResolvedValue('saved')
  patchFriend.mockReset().mockResolvedValue('saved')
  listTodos.mockReset().mockResolvedValue([
    { id: 't1', title: 'Test film', category: 'Recommendation', due: null, done: false, done_at: null, created_at: '2026-12-19T10:00:00.000Z', friend_id: ana.id },
    { id: 't2', title: 'Other film', category: 'Recommendation', due: null, done: false, done_at: null, created_at: '2026-12-19T10:00:00.000Z', friend_id: null },
  ])
  saveTodo.mockReset().mockResolvedValue('saved')
  deleteTodo.mockReset().mockResolvedValue('saved')
  location.hash = '#/friends'
  localStorage.setItem('cache:settings', JSON.stringify(SETTINGS))
})
afterEach(() => vi.useRealTimers())

test('list: search ignores diacritics, location filter A–Z, no circle filter, birthday chip (22.12)', async () => {
  render(<Friends />)
  expect(await screen.findByText('3 people')).toBeInTheDocument()
  expect(screen.getByLabelText('Birthday in 4 days')).toBeInTheDocument()
  fireEvent.input(screen.getByLabelText('Search friends'), { target: { value: 'brasov' } })
  expect(screen.getByText('1 of 3 people')).toBeInTheDocument()
  fireEvent.input(screen.getByLabelText('Search friends'), { target: { value: '' } })
  const place = screen.getByLabelText('Location') as HTMLSelectElement
  expect([...place.options].map((o) => o.text)).toEqual(['Location', 'Berlin (1)', 'Brașov (1)', 'No location yet (1)'])
  expect(screen.getAllByRole('combobox')).toEqual([place])
  fireEvent.change(place, { target: { value: '-' } })
  expect(screen.getByText('1 of 3 people')).toBeInTheDocument()
  // The status numbers follow the location.
  expect(screen.getByRole('button', { name: 'Acquaintances 1' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Close 0' })).toBeInTheDocument()
  fireEvent.change(place, { target: { value: '' } })
})

test('status filter: a tap filters and greys the other two, a second tap or the middle shows everyone (22.12)', async () => {
  const { container } = render(<Friends />)
  await screen.findByText('3 people')
  const names = () => within(screen.getByRole('group', { name: 'Status' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
  const ring = (s: string) => container.querySelector(`.fr-status__ring [data-status="${s}"]`)!
  expect(names()).toEqual(['Acquaintances 2', 'Friends 0', 'Close 1'])
  expect(ring('all')).toHaveTextContent('3')
  expect(container.querySelectorAll('.fr-status .is-off')).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Close 1' }))
  expect(screen.getAllByRole('link')).toHaveLength(1)
  expect(ring('all')).toHaveTextContent('1')
  expect(ring('Acquaintance')).toHaveClass('is-off')
  expect(ring('Friend')).toHaveClass('is-off')
  expect(ring('Close friend')).toHaveClass('is-close')
  fireEvent.click(ring('Acquaintance')) // the rings work too, and switch
  expect(screen.getAllByRole('link')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Acquaintances 2' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(ring('Acquaintance'))
  expect(screen.getAllByRole('link')).toHaveLength(3)
  fireEvent.click(screen.getByRole('button', { name: 'Friends 0' }))
  expect(screen.getByText('Nobody matches')).toBeInTheDocument()
  fireEvent.click(ring('all'))
  expect(screen.getAllByRole('link')).toHaveLength(3)
})

test('add a friend: Enter saves and opens the profile', async () => {
  render(<Friends />)
  await screen.findByText('3 people')
  fireEvent.input(screen.getByLabelText('Add a friend'), { target: { value: 'Test New' } })
  fireEvent.submit(screen.getByLabelText('Add a friend').closest('form')!)
  await waitFor(() => expect(saveFriend).toHaveBeenCalledWith(expect.objectContaining({ name: 'Test New' })))
  await waitFor(() => expect(location.hash).toBe('#/friends/f0000000-0000-4000-8000-0000000000ff'))
})

test('profile: likes green, dislikes red, birthday card with gift ideas, only their to-dos', async () => {
  render(<Friends id={ana.id} />)
  expect(await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })).toBeInTheDocument()
  const likes = screen.getByRole('region', { name: 'Likes' })
  expect(within(likes).getByText('Tiramisu').closest('li')).toHaveClass('fr-chip--like')
  expect(within(screen.getByRole('region', { name: 'Dislikes' })).getByText('Loud bars').closest('li')).toHaveClass('fr-chip--dislike')
  const bday = screen.getByRole('region', { name: 'Birthday' })
  expect(bday).toHaveTextContent('Birthday in 4 days')
  expect(bday).toHaveTextContent('Thu 24 Dec 2026')
  expect(bday).toHaveTextContent('Gift ideas from their likes')
  expect(await screen.findByText('Test film')).toBeInTheDocument()
  expect(screen.queryByText('Other film')).toBeNull()
  expect(screen.getByText('Has a cat')).toBeInTheDocument()
})

test('profile: add a like with Enter, remove a dislike', async () => {
  render(<Friends id={ana.id} />)
  await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })
  fireEvent.input(screen.getByLabelText('Add to Likes'), { target: { value: 'Concert' } })
  fireEvent.submit(screen.getByLabelText('Add to Likes').closest('form')!)
  await waitFor(() => expect(patchFriend).toHaveBeenLastCalledWith(ana.id, { likes: ['Tiramisu', 'Chess', 'Concert'] }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove Loud bars from Dislikes' }))
  await waitFor(() => expect(patchFriend).toHaveBeenLastCalledWith(ana.id, { dislikes: [] }))
})

test('profile: a book added there is linked to the friend', async () => {
  render(<Friends id={ana.id} />)
  await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })
  const input = screen.getByLabelText('Add a task, film, book or conversation for Ani')
  fireEvent.input(input, { target: { value: 'Test novel' } })
  fireEvent.submit(input.closest('form')!)
  fireEvent.click(await screen.findByRole('button', { name: 'Recommendation' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ title: 'Test novel', category: 'Recommendation', friend_id: ana.id, due: null })))
})

test('edit sheet: birthday with day / month and no year; closeness', async () => {
  render(<Friends id={bob.id} />)
  await screen.findByRole('heading', { name: 'Test Bob Ionescu', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Birthday day'), { target: { value: '5' } })
  fireEvent.change(within(dialog).getByLabelText('Birthday month'), { target: { value: '7' } })
  // 20.12: the form offers only the 3 steps and starts on the friend's own one.
  const close = within(dialog).getByLabelText('Closeness') as HTMLSelectElement
  expect([...close.options].map((o) => o.text)).toEqual(['Acquaintance', 'Friend', 'Close friend'])
  expect(close.value).toBe('Acquaintance')
  fireEvent.change(close, { target: { value: 'Friend' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(bob.id, expect.objectContaining({
    birth_day: 5, birth_month: 7, birth_year: null, closeness: 'Friend', city: 'Berlin', bday_task_year: null,
  })))
  // The form never writes chips: they may have changed meanwhile.
  expect(patchFriend.mock.calls[0][1]).not.toHaveProperty('likes')
})

test('edit sheet: a moved birthday removes the open birthday to-do with the old date; other edits keep the mark', async () => {
  const { birthdayTodoId } = await import('../../friends/friends')
  const old = { id: birthdayTodoId(ana.id, 2026), title: "Test Ana Pop's birthday", category: 'Task', due: '2026-12-24', done: false, done_at: null, created_at: '2026-12-19T10:00:00.000Z', friend_id: ana.id }
  listTodos.mockResolvedValue([old])
  render(<Friends id={ana.id} />)
  await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  let dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Phone'), { target: { value: '0700 000 001' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledTimes(1))
  expect(patchFriend.mock.calls[0][1]).not.toHaveProperty('bday_task_year')
  expect(deleteTodo).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Birthday day'), { target: { value: '27' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(deleteTodo).toHaveBeenCalledWith(old.id))
  await waitFor(() => expect(patchFriend).toHaveBeenLastCalledWith(ana.id, expect.objectContaining({ birth_day: 27, bday_task_year: null })))
})

test('a removed friend shows a plain message, not a crash', async () => {
  render(<Friends id="f0000000-0000-4000-8000-00000000dead" />)
  expect(await screen.findByText('This person is not in your friends any more')).toBeInTheDocument()
})

test('two quick chip adds both stick: the second builds on the first while it is still saving (review 20.12)', async () => {
  let release!: () => void
  patchFriend.mockImplementationOnce(() => new Promise((ok) => { release = () => ok('saved') }))
  render(<Friends id={ana.id} />)
  await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })
  const input = screen.getByLabelText('Add to Likes')
  fireEvent.input(input, { target: { value: 'Coffee' } })
  fireEvent.submit(input.closest('form')!)
  expect(within(screen.getByRole('region', { name: 'Likes' })).getByText('Coffee')).toBeInTheDocument()
  fireEvent.input(input, { target: { value: 'Books' } })
  fireEvent.submit(input.closest('form')!)
  expect(patchFriend).toHaveBeenLastCalledWith(ana.id, { likes: ['Tiramisu', 'Chess', 'Coffee', 'Books'] })
  // A dislike sends only its own column: nothing else of the row is overwritten.
  fireEvent.click(screen.getByRole('button', { name: 'Remove Loud bars from Dislikes' }))
  expect(patchFriend).toHaveBeenLastCalledWith(ana.id, { dislikes: [] })
  release()
})

test('Undo after deleting a friend brings them back; their to-dos never lost the link', async () => {
  render(<Friends />)
  await screen.findByText('3 people')
  fireEvent.click(screen.getByRole('button', { name: 'Trash Test Ana Pop (Ani)', hidden: true }))
  await waitFor(() => expect(deleteFriend).toHaveBeenCalledWith(ana.id))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveFriend).toHaveBeenCalledWith(expect.objectContaining({ id: ana.id, name: ana.name })))
  expect(saveTodo).not.toHaveBeenCalled()
})

// 20.12: partner details, special dates, times together. Made-up partner and dates.
const { specialTodoId } = await import('../../friends/friends')
const { Icon } = await import('../../ui/icons')
const iconPath = (name: 'heart' | 'cake' | 'chat') => render(<Icon name={name} />).container.querySelector('path')!.getAttribute('d')
const mar = friend({
  name: 'Test Maria Lup', circle: 'Partner', together_since: '2026-09-01',
  special_dates: [
    { key: 'ab12', label: 'Anniversary', day: 25, month: 12, year: 2025, task_year: null },
    { key: 'cd34', label: 'Name day', day: 24, month: 6, year: null, task_year: null },
  ],
  details: [
    { section: 'Favourites', label: 'Colour', value: 'Green' },
    { section: 'Childhood', label: '', value: 'Grew up by the sea\nTwo brothers' },
    { section: 'Favourites', label: 'Flower', value: 'Peonies' },
  ],
  moments: [
    { key: 'aaaaaa', date: '2026-10-12', what: 'Concert night', place: 'Test Concert Hall' },
    { key: 'bbbbbb', date: '2026-11-03', what: 'Hike', place: null },
  ],
})

// The fake store never updates, so the saves are held open: the profile's overlay keeps showing them.
const holdSaves = () => patchFriend.mockImplementation(() => new Promise(() => {}))

test('list: heart chip for a special date 7 days away or less; the partner shows days together', async () => {
  listFriends.mockResolvedValue([ana, bob, mar])
  render(<Friends />)
  expect(await screen.findByLabelText('Special date in 5 days')).toHaveTextContent('5d')
  expect(screen.getByLabelText('Birthday in 4 days')).toBeInTheDocument()
  const row = screen.getByText('Test Maria Lup').closest('a')!
  // First in the line, so a narrow phone cuts the circle, never the count (review 20.12).
  expect(row.querySelector('.fr-row__sub')!.textContent).toBe('110 days together · No city · Partner · Acquaintance')
  expect(screen.getByText('Test Bob Ionescu').closest('a')).not.toHaveTextContent('days')
})

test('profile: days together, special dates soonest first, details by section, times together newest first', async () => {
  listFriends.mockResolvedValue([mar])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })
  expect(screen.getByText(/110 days together/).closest('p')).toHaveTextContent('110 days together · since 1 Sep 2026')
  const dates = within(screen.getByRole('region', { name: 'Special dates' })).getAllByRole('button')
  expect(dates[0]).toHaveTextContent('Anniversary in 5 days')
  expect(dates[0]).toHaveTextContent('Fri 25 Dec 2026')
  expect(dates[0]).toHaveClass('fr-card--bday')
  expect(dates[1]).toHaveTextContent('Name day · 24 Jun · in 186 days')
  expect(dates[2]).toHaveTextContent('+ Add a date')
  const details = screen.getByRole('region', { name: 'Details' })
  const groups = within(details).getAllByRole('group')
  expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Favourites', 'Childhood'])
  expect(within(groups[0]).getAllByRole('button').map((b) => b.textContent)).toEqual(['Colour — Green', 'Flower — Peonies', '+ Add a line'])
  // Line breaks are kept (pre-line), never cut.
  expect(within(groups[1]).getByText(/Grew up by the sea/).textContent).toBe('Grew up by the sea\nTwo brothers')
  const times = within(screen.getByRole('region', { name: 'Times together' })).getAllByRole('button')
  expect(times.map((b) => b.textContent)).toEqual(['3 Nov 2026 · Hike', '12 Oct 2026 · Concert night · Test Concert Hall', '+ Add a time'])
  // Order on the page: together, birthday, special dates, likes, details, times, to-dos.
  const order = [...document.querySelectorAll('.fr-together, .fr-line, section[aria-label]')].map((x) => x.getAttribute('aria-label') ?? x.className)
  expect(order.slice(0, 9)).toEqual(['fr-together', 'fr-line', 'Special dates', 'Social groups', 'Likes', 'Dislikes', 'Gift ideas', 'Details', 'Times together'])
})

test('profile: details edits send only the details column; a new line goes under its own section', async () => {
  holdSaves()
  listFriends.mockResolvedValue([mar])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })
  const fav = within(screen.getByRole('region', { name: 'Details' })).getByRole('group', { name: 'Favourites' })
  fireEvent.click(within(fav).getByRole('button', { name: '+ Add a line' }))
  let dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByLabelText('Section')).toHaveValue('Favourites')
  fireEvent.input(within(dialog).getByLabelText('Label (optional)'), { target: { value: 'Food' } })
  fireEvent.input(within(dialog).getByLabelText('Text'), { target: { value: 'Sushi' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(patchFriend).toHaveBeenLastCalledWith(mar.id, { details: [
    mar.details[0], mar.details[1], mar.details[2], { section: 'Favourites', label: 'Food', value: 'Sushi' },
  ] })
  // Shows at once (the overlay), before the save lands.
  expect(screen.getByRole('button', { name: 'Food — Sushi' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Colour — Green' }))
  dialog = await screen.findByRole('dialog')
  const calls = patchFriend.mock.calls.length
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
  // One tap only asks (review 20.12); Yes removes.
  expect(patchFriend.mock.calls.length).toBe(calls)
  expect(within(dialog).getByText('Remove?')).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(patchFriend.mock.lastCall![1].details.map((d: { value: string }) => d.value)).toEqual(['Grew up by the sea\nTwo brothers', 'Peonies', 'Sushi']))
  fireEvent.click(screen.getByRole('button', { name: '+ Add a section' }))
  dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Text'), { target: { value: 'No section' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Section: 1 to 60 characters')
  fireEvent.input(within(dialog).getByLabelText('Section'), { target: { value: 'Logistics' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(patchFriend.mock.lastCall![1].details.at(-1)).toEqual({ section: 'Logistics', label: '', value: 'No section' })
  for (const [, cols] of patchFriend.mock.calls) expect(Object.keys(cols)).toEqual(['details'])
})

test('profile: times together add and remove, only the moments column', async () => {
  holdSaves()
  listFriends.mockResolvedValue([mar])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: '+ Add a time' }))
  const dialog = await screen.findByRole('dialog')
  // A new time starts on today.
  expect(within(dialog).getByLabelText('When day')).toHaveValue('20')
  fireEvent.input(within(dialog).getByLabelText('What'), { target: { value: 'Christmas market' } })
  fireEvent.input(within(dialog).getByLabelText('Place (optional)'), { target: { value: 'Test Square' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  const sent = patchFriend.mock.lastCall![1]
  expect(Object.keys(sent)).toEqual(['moments'])
  expect(sent.moments[2]).toEqual({ key: expect.stringMatching(/^[0-9a-f]{6}$/), date: '2026-12-20', what: 'Christmas market', place: 'Test Square' })
  expect(within(screen.getByRole('region', { name: 'Times together' })).getAllByRole('button')[0]).toHaveTextContent('20 Dec 2026 · Christmas market · Test Square')
  fireEvent.click(screen.getByRole('button', { name: '3 Nov 2026 · Hike' }))
  const sheet = await screen.findByRole('dialog')
  fireEvent.click(within(sheet).getByRole('button', { name: 'Remove' }))
  expect(patchFriend.mock.lastCall![1].moments).toHaveLength(3)
  fireEvent.click(within(sheet).getByRole('button', { name: 'Yes' }))
  expect(patchFriend.mock.lastCall![1].moments.map((m: { what: string }) => m.what)).toEqual(['Concert night', 'Christmas market'])
})

test('profile: add a special date; moving one removes its open to-do and clears its mark; a label edit keeps both', async () => {
  holdSaves()
  const marked = { ...mar, special_dates: [{ ...mar.special_dates[0], task_year: 2026 }, mar.special_dates[1]] }
  const open = { id: specialTodoId(mar.id, 'ab12', '2026-12-25'), title: 'Anniversary · Test', category: 'Task', due: '2026-12-25', done: false, done_at: null, created_at: '2026-12-18T10:00:00.000Z', friend_id: mar.id }
  const other = { ...open, id: specialTodoId(mar.id, 'cd34', '2027-06-24') }
  // Last year's to-do for the same date, ticked: it stays (review 20.12).
  const ticked = { ...open, id: specialTodoId(mar.id, 'ab12', '2025-12-25'), due: '2025-12-25', done: true, done_at: '2025-12-25T10:00:00.000Z' }
  listFriends.mockResolvedValue([marked])
  listTodos.mockResolvedValue([open, other, ticked])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })

  fireEvent.click(screen.getByRole('button', { name: /Anniversary in 5 days/ }))
  let dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Our anniversary' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledTimes(1))
  expect(patchFriend.mock.lastCall).toEqual([mar.id, { special_dates: [{ ...marked.special_dates[0], label: 'Our anniversary' }, marked.special_dates[1]] }])
  expect(deleteTodo).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: /Our anniversary in 5 days/ }))
  dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Date day'), { target: { value: '27' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledTimes(2))
  expect(deleteTodo.mock.calls).toEqual([[open.id]])
  expect(patchFriend.mock.lastCall![1].special_dates[0]).toEqual({ key: 'ab12', label: 'Our anniversary', day: 27, month: 12, year: 2025, task_year: null })

  fireEvent.click(screen.getByRole('button', { name: '+ Add a date' }))
  dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'First date' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Pick day and month')
  fireEvent.change(within(dialog).getByLabelText('Date day'), { target: { value: '3' } })
  fireEvent.change(within(dialog).getByLabelText('Date month'), { target: { value: '8' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledTimes(3))
  const sent = patchFriend.mock.lastCall![1]
  expect(Object.keys(sent)).toEqual(['special_dates'])
  expect(sent.special_dates[2]).toEqual({ key: expect.stringMatching(/^[0-9a-f]{4}$/), label: 'First date', day: 3, month: 8, year: null, task_year: null })
  expect(screen.getByRole('button', { name: /First date · 3 Aug · in \d+ days/ })).toBeInTheDocument()
})

test('profile: removing a special date (after Yes) removes its open to-do too; a ticked one for it stays', async () => {
  const open = { id: specialTodoId(mar.id, 'cd34', '2027-06-24'), title: 'Name day · Test', category: 'Task', due: '2027-06-24', done: false, done_at: null, created_at: '2026-12-18T10:00:00.000Z', friend_id: mar.id }
  // A real special-date to-do of the same date, ticked (review 20.12): only `!t.done` keeps it.
  const ticked = { ...open, id: specialTodoId(mar.id, 'cd34', '2026-06-24'), due: '2026-06-24', done: true, done_at: '2026-06-24T10:00:00.000Z' }
  listFriends.mockResolvedValue([mar])
  listTodos.mockResolvedValue([open, ticked])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: /Name day · 24 Jun/ }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
  expect(patchFriend).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(mar.id, { special_dates: [mar.special_dates[0]] }))
  expect(deleteTodo.mock.calls).toEqual([[open.id]])
})

test('profile: special-date to-dos get a heart; the picker offers the partner list by its label and keeps the friend', async () => {
  const sd = { id: specialTodoId(mar.id, 'ab12', '2026-12-25'), title: 'Anniversary · Maria', category: 'Task', due: '2026-12-25', done: false, done_at: null, created_at: '2026-12-19T10:00:00.000Z', friend_id: mar.id }
  const talk = { ...sd, id: 'f1000000-0000-4000-8000-000000000001', title: 'Test topic', category: 'Partner', due: null }
  listFriends.mockResolvedValue([mar])
  listTodos.mockResolvedValue([sd, talk])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })
  const heart = iconPath('heart'), chat = iconPath('chat')
  const sdRow = (await screen.findByText('Anniversary · Maria')).closest('a')!
  expect(sdRow.querySelector('path')!.getAttribute('d')).toBe(heart)
  expect(screen.getByText('Test topic').closest('a')!.querySelector('path')!.getAttribute('d')).toBe(chat)
  const input = screen.getByLabelText('Add a task, film, book or conversation for Test')
  fireEvent.input(input, { target: { value: 'Ask about the trip' } })
  fireEvent.submit(input.closest('form')!)
  const picker = await screen.findByRole('dialog')
  expect(within(picker).getAllByRole('button').map((b) => b.textContent)).toEqual(['×', 'Task', 'Test Partner conversations', 'Recommendation'])
  fireEvent.click(within(picker).getByRole('button', { name: 'Test Partner conversations' }))
  await waitFor(() => expect(saveTodo).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ask about the trip', category: 'Partner', friend_id: mar.id, due: null })))
})

test('edit sheet: Together since is saved with the sheet and can be cleared', async () => {
  listFriends.mockResolvedValue([mar])
  render(<Friends id={mar.id} />)
  await screen.findByRole('heading', { name: 'Test Maria Lup', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  let dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Together since day'), { target: { value: '5' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(mar.id, expect.objectContaining({ together_since: '2026-09-05' })))
  // The sheet never writes the profile's own columns.
  for (const k of ['details', 'special_dates', 'moments']) expect(patchFriend.mock.lastCall![1]).not.toHaveProperty(k)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenLastCalledWith(mar.id, expect.objectContaining({ together_since: null })))
})

test('edit sheet: a half-picked Together since asks for the rest', async () => {
  render(<Friends id={bob.id} />)
  await screen.findByRole('heading', { name: 'Test Bob Ionescu', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Together since month'), { target: { value: '3' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Together since: pick day, month and year, or Clear')
  expect(patchFriend).not.toHaveBeenCalled()
})

test('partner: "Partner" is always suggested, any case is saved as "Partner"; the list counts 1 day in the singular (review 20.12)', async () => {
  render(<Friends id={bob.id} />)
  await screen.findByRole('heading', { name: 'Test Bob Ionescu', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const dialog = await screen.findByRole('dialog')
  // Nobody is a Partner yet, still offered.
  expect([...dialog.querySelectorAll('#fr-circles option')].map((o) => o.getAttribute('value'))).toContain('Partner')
  fireEvent.input(within(dialog).getByLabelText('Circle'), { target: { value: ' partner ' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(bob.id, expect.objectContaining({ circle: 'Partner' })))
})

test('list: a partner typed in lower case still shows the days together', async () => {
  listFriends.mockResolvedValue([{ ...mar, circle: 'partner', together_since: '2026-12-19' }])
  render(<Friends />)
  const row = (await screen.findByText('Test Maria Lup')).closest('a')!
  expect(row.querySelector('.fr-row__sub')!.textContent).toBe('1 day together · No city · partner · Acquaintance')
})

test('list rows and the profile chip carry the closeness colour: Friend yellow, Close friend blue, Acquaintance as is (20.12)', async () => {
  listFriends.mockResolvedValue([ana, { ...bob, closeness: 'Friend' }, cia])
  const { unmount } = render(<Friends />)
  const row = async (name: string) => (await screen.findByText(name)).closest('a')!
  expect(await row('Test Ana Pop (Ani)')).toHaveClass('fr-row', 'fr-row--close')
  expect(await row('Test Bob Ionescu')).toHaveClass('fr-row', 'fr-row--friend')
  expect((await row('Test Cia Marin')).className).toBe('fr-row')
  unmount()
  render(<Friends id={ana.id} />)
  await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })
  expect(screen.getByText('Close friend', { selector: '.fr-chip' })).toHaveClass('fr-chip--close')
})

test('edit sheet: a volunteer is saved in the volunteer circle, keeps their city and "know from"; no city guess for them', async () => {
  const eva = friend({ name: 'Test Eva Volunteer', circle: 'Volunteers', know_from: 'Volunteer at Test Club' })
  listFriends.mockResolvedValue([ana, bob, cia, eva])
  render(<Friends id={bob.id} />)
  await screen.findByRole('heading', { name: 'Test Bob Ionescu', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(bob.id, expect.objectContaining({ circle: 'Test Circle', city: 'Berlin' })))
  location.hash = `#/friends/${eva.id}`
  patchFriend.mockClear()
  const { unmount } = render(<Friends id={eva.id} />)
  await screen.findByRole('heading', { name: 'Test Eva Volunteer', level: 1 })
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' }).at(-1)!)
  const dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Know them from'), { target: { value: 'Volunteer at Test Club, again' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(eva.id, expect.objectContaining({
    circle: 'Test Circle', city: null, know_from: 'Volunteer at Test Club, again',
  })))
  unmount()
})

test('edit sheet: the city is guessed only when circle or "know from" changes; a later edit never adds one', async () => {
  const club = friend({ name: 'Test Gia Club', circle: 'Test Club', know_from: 'Summer camp' })
  listFriends.mockResolvedValue([ana, bob, cia, club])
  render(<Friends id={club.id} />)
  await screen.findByRole('heading', { name: 'Test Gia Club', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  let dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Phone'), { target: { value: '0700 000 000' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(club.id, expect.objectContaining({ circle: 'Test Club', city: null })))
  patchFriend.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Know them from'), { target: { value: 'From test club' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(club.id, expect.objectContaining({ city: 'Testville' })))
})

test('edit sheet, no settings: circle saved as typed and no city guessed', async () => {
  localStorage.removeItem('cache:settings')
  render(<Friends id={bob.id} />)
  await screen.findByRole('heading', { name: 'Test Bob Ionescu', level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Know them from'), { target: { value: 'Volunteer at Test Club' } })
  fireEvent.input(within(dialog).getByLabelText('City'), { target: { value: '' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patchFriend).toHaveBeenCalledWith(bob.id, expect.objectContaining({ circle: 'Volunteers', city: null })))
})
