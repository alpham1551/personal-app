import { vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/preact'

const loadGroceries = vi.hoisted(() => vi.fn())
const listTodos = vi.hoisted(() => vi.fn())
vi.mock('../data/groceries', () => ({ loadGroceries }))
vi.mock('../data/todos', () => ({ listTodos }))
import { BottomBar } from './BottomBar'
import { listsChanged } from '../lists/events'

// Made-up lists data.
const gItem = (id: string, qty: number) => ({ id, name: `Test item ${id}`, category_id: 'c', frequency_id: 'f', position: 1, qty, got: false, auto_added: false })
const task = (id: string, due: string | null) => ({ id, title: `Test ${id}`, category: 'Task', due, done: false, done_at: null, created_at: '2026-12-01T10:00:00Z' })
const groceries = (items: unknown[]) => ({ groups: [], items, lines: [], autoaddWeek: null })
const lists = () => screen.getAllByRole('link')[2]

beforeEach(() => {
  loadGroceries.mockReset().mockResolvedValue(groceries([]))
  listTodos.mockReset().mockResolvedValue([])
})

test('bottom bar has 5 links in order', () => {
  render(<BottomBar current="today" />)
  const links = screen.getAllByRole('link')
  expect(links.map(l => l.getAttribute('aria-label'))).toEqual(['Today', 'Health', 'Lists', 'Friends', 'My card'])
  expect(links.map(l => l.getAttribute('href'))).toEqual(['#/today', '#/health', '#/lists', '#/friends', '#/people'])
})

test('current link marked', () => {
  render(<BottomBar current="people" />)
  const marked = screen.getAllByRole('link').filter(l => l.getAttribute('aria-current') === 'page')
  expect(marked.map(l => l.getAttribute('aria-label'))).toEqual(['My card'])
})

test('no visible text in bar when nothing is open', async () => {
  render(<BottomBar current="today" />)
  await waitFor(() => expect(loadGroceries).toHaveBeenCalled())
  expect(screen.getByRole('navigation').textContent!.trim()).toBe('')
  expect(lists()).toHaveAttribute('aria-label', 'Lists')
})

test('badge shows to-buy + due-in-7 count, hidden at 0', async () => {
  const today = new Date()
  const iso = (n: number) => new Date(today.getTime() + n * 86_400_000).toISOString().slice(0, 10)
  loadGroceries.mockResolvedValue(groceries([gItem('a', 1), gItem('b', 3), gItem('c', 0)]))
  listTodos.mockResolvedValue([task('soon', iso(2)), task('late', iso(-3)), task('far', iso(20)), task('nodate', null)])
  render(<BottomBar current="today" />)
  await waitFor(() => expect(lists()).toHaveAttribute('aria-label', 'Lists, 4 open'))
  expect(lists()).toHaveTextContent('4')

  loadGroceries.mockResolvedValue(groceries([]))
  listTodos.mockResolvedValue([])
  act(() => listsChanged())
  await waitFor(() => expect(lists()).toHaveAttribute('aria-label', 'Lists'))
  expect(lists().textContent).toBe('')
})

test('badge reload waits 400 ms after the last lists change', async () => {
  render(<BottomBar current="today" />)
  await waitFor(() => expect(loadGroceries).toHaveBeenCalledTimes(1))
  vi.useFakeTimers()
  try {
    act(() => { listsChanged(); listsChanged() })
    vi.advanceTimersByTime(300)
    act(() => listsChanged()) // every +/- tap fires one; only the last one counts
    vi.advanceTimersByTime(399)
    expect(loadGroceries).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(loadGroceries).toHaveBeenCalledTimes(2)
    expect(listTodos).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
  }
})
