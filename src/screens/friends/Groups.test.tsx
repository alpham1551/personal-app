import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { friend } from '../../test/friendFixture'

// Made-up people and an in-memory table behind the real data layer. Today is fixed to Sun 20.12.2026.
const db = vi.hoisted(() => ({ rows: [] as any[], wait: null as null | Promise<void>, fail: '' }))
vi.mock('../../data/supabase', () => ({
  supabase: { from: () => ({
    select: () => ({ order: async () => ({ data: structuredClone(db.rows), error: null }) }),
    upsert: async (r: any) => { await db.wait; db.rows = [...db.rows.filter((x) => x.id !== r.id), r]; return { error: null } },
    update: (f: any) => ({ eq: async (_: string, id: string) => { await db.wait; if (db.fail) return { error: { message: db.fail } }; db.rows = db.rows.map((x) => (x.id === id ? { ...x, ...f } : x)); return { error: null } } }),
    delete: () => ({ eq: async (_: string, id: string) => { db.rows = db.rows.filter((x) => x.id !== id); return { error: null } } }),
  }) },
}))
const ana = friend({ name: 'Test Ana' })
const bob = friend({ name: 'Test Bob', circle: 'Hometown' })
vi.mock('../../data/friends', () => ({
  FRIENDS_CHANGED: 'friends:changed', peekFriends: () => null, listFriends: async () => [ana, bob], saveFriend: vi.fn(), deleteFriend: vi.fn(), patchFriend: vi.fn(), newFriend: vi.fn(),
}))
vi.mock('../../data/todos', () => ({ peekTodos: () => null, listTodos: async () => [], saveTodo: vi.fn(), deleteTodo: vi.fn() }))
import { Friends } from './Friends'

const ID = 'a0000000-0000-4000-8000-000000000001'
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
  localStorage.clear()
  db.wait = null; db.fail = ''
  db.rows = [{ id: ID, name: 'Test Club', member_ids: [ana.id], visits: [{ key: 'v1', date: '2026-11-02', score: 6, note: null }], created_at: '2026-11-02T10:00:00.000Z' }]
})
afterEach(() => vi.useRealTimers())

test('list: shows score and people; adding a group opens it; the same name twice is refused', async () => {
  render(<Friends id="groups" />)
  expect(await screen.findByText('Test Club')).toBeInTheDocument()
  expect(await screen.findByText('1 person · last 2 Nov 2026')).toBeInTheDocument()
  const box = screen.getByLabelText('Add a social group')
  fireEvent.input(box, { target: { value: 'test club' } })
  fireEvent.submit(box.closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent('already have')
  expect(db.rows).toHaveLength(1)
  fireEvent.input(box, { target: { value: 'Test Choir' } })
  fireEvent.submit(box.closest('form')!)
  await waitFor(() => expect(db.rows.map((r) => r.name)).toEqual(['Test Club', 'Test Choir']), { timeout: 3000 })
  await waitFor(() => expect(location.hash).toBe(`#/friends/groups?id=${db.rows[1].id}`), { timeout: 3000 })
})

test('a visit needs a score; saved with yesterday and 9; the average follows', async () => {
  render(<Friends id="groups" params={{ id: ID }} />)
  fireEvent.click(await screen.findByText('Add a visit'))
  const sheet = within(screen.getByRole('dialog'))
  fireEvent.click(sheet.getByText('Yesterday'))
  fireEvent.click(sheet.getByText('Save'))
  expect(sheet.getByRole('alert')).toHaveTextContent('1 to 10')
  fireEvent.click(sheet.getByText('9'))
  fireEvent.click(sheet.getByText('Save'))
  await waitFor(() => expect(db.rows[0].visits).toHaveLength(2), { timeout: 3000 })
  expect(db.rows[0].visits[1]).toMatchObject({ date: '2026-12-19', score: 9, note: null })
  expect(await screen.findByText('7.5')).toBeInTheDocument()
  expect(screen.getByText('First met 2 Nov 2026')).toBeInTheDocument()
})

test('rename keeps people and visits; two quick taps on people both count', async () => {
  render(<Friends id="groups" params={{ id: ID }} />)
  fireEvent.click(await screen.findByText('Edit'))
  fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Test New Name' } })
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() => expect(db.rows[0].name).toBe('Test New Name'), { timeout: 3000 })
  expect(db.rows[0].visits).toHaveLength(1)
  fireEvent.click(await screen.findByText('Add or remove people'))
  const sheet = within(screen.getByRole('dialog'))
  fireEvent.click(sheet.getByText('Test Bob'))
  fireEvent.click(sheet.getByText('Test Ana'))
  await waitFor(() => expect(db.rows[0].member_ids).toEqual([bob.id]), { timeout: 3000 })
})

test('from a profile: a friend is added to a group', async () => {
  render(<Friends id={bob.id} />)
  fireEvent.click(await screen.findByText('+ Add to a group'))
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Test Club'))
  await waitFor(() => expect(db.rows[0].member_ids).toEqual([ana.id, bob.id]), { timeout: 3000 })
})

/** Holds every save until released, like a slow connection. */
function slow() { let go = () => {}; db.wait = new Promise((r) => { go = () => { db.wait = null; r() } }); return () => go() }

test('slow connection: a tick shows at once and a second tap undoes it', async () => {
  render(<Friends id="groups" params={{ id: ID }} />)
  fireEvent.click(await screen.findByText('Add or remove people'))
  const row = () => within(screen.getByRole('dialog')).getByText('Test Bob').closest('button')!
  const release = slow()
  fireEvent.click(row())
  expect(row()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(row())
  expect(row()).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Test Ana'))
  release()
  await waitFor(() => expect(db.rows[0].member_ids).toEqual([]), { timeout: 3000 })
})

test('slow connection: Enter twice makes one group', async () => {
  render(<Friends id="groups" />)
  await screen.findByText('Test Club')
  const box = screen.getByLabelText('Add a social group')
  const release = slow()
  fireEvent.input(box, { target: { value: 'Test Choir' } })
  fireEvent.submit(box.closest('form')!)
  fireEvent.submit(box.closest('form')!)
  release()
  await waitFor(() => expect(location.hash).toContain('groups?id='), { timeout: 3000 })
  await waitFor(() => expect(db.rows.map((r) => r.name)).toEqual(['Test Club', 'Test Choir']), { timeout: 3000 })
})

test('a refused visit keeps the sheet open with what was typed; it starts on Today, not on the text box', async () => {
  render(<Friends id="groups" params={{ id: ID }} />)
  fireEvent.click(await screen.findByText('Add a visit'))
  expect(screen.getByText('Today')).toHaveFocus()
  fireEvent.click(screen.getByText('8'))
  fireEvent.input(screen.getByLabelText('Why (optional)'), { target: { value: 'Test note' } })
  db.fail = 'Test refusal'
  fireEvent.click(screen.getByText('Save'))
  expect(await screen.findByText('Test refusal')).toBeInTheDocument()
  expect(screen.getByLabelText('Why (optional)')).toHaveValue('Test note')
  db.fail = ''
  fireEvent.click(screen.getByText('Save'))
  await waitFor(() => expect(db.rows[0].visits).toHaveLength(2), { timeout: 3000 })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 })
})
