import { vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'

const loadGroceries = vi.hoisted(() => vi.fn())
const runAutoAdd = vi.hoisted(() => vi.fn())
const saveItem = vi.hoisted(() => vi.fn())
const groceryRefusals = vi.hoisted(() => vi.fn())
const clearGroceryRefusals = vi.hoisted(() => vi.fn())
const listTodos = vi.hoisted(() => vi.fn())
const saveTodo = vi.hoisted(() => vi.fn())
const todoRefusals = vi.hoisted(() => vi.fn())
const clearTodoRefusals = vi.hoisted(() => vi.fn())
vi.mock('../../data/groceries', () => ({
  loadGroceries, runAutoAdd, saveItem, peekGroceries: () => null, deleteItem: vi.fn(), saveGroup: vi.fn(), deleteGroup: vi.fn(), saveTick: vi.fn(), saveUntick: vi.fn(),
  groceryRefusals, clearGroceryRefusals,
}))
vi.mock('../../data/todos', () => ({ listTodos, saveTodo, peekTodos: () => null, deleteTodo: vi.fn(), todoRefusals, clearTodoRefusals }))
vi.mock('../../data/settings', async (importOriginal) => {
  // Made-up partner list label.
  const real = await importOriginal<typeof import('../../data/settings')>()
  const s = { ...real.EMPTY_SETTINGS, partner_list_label: 'Test Partner' }
  return { ...real, peekSettings: () => s, loadSettings: () => Promise.resolve(s) }
})
import { Lists } from './Lists'

// Made-up lists data.
const item = { id: 'i1', name: 'Test apples', category_id: 'c-a', frequency_id: 'f-1', position: 1, qty: 2, auto_added: false }
const groups = [
  { id: 'c-a', kind: 'category', name: 'Test aisle A', position: 1 },
  { id: 'f-1', kind: 'frequency', name: 'When needed', position: 1 },
]
const film = { id: 'film', title: 'Film A', category: 'Task', due: null, done: false, done_at: null, created_at: '2026-12-10T10:00:00.000Z' }

beforeEach(() => {
  loadGroceries.mockReset().mockResolvedValue({ groups, items: [item], lines: [], autoaddWeek: '2026-12-19' })
  runAutoAdd.mockReset().mockResolvedValue(0)
  saveItem.mockReset().mockResolvedValue('saved')
  groceryRefusals.mockReset().mockReturnValue([])
  clearGroceryRefusals.mockReset()
  listTodos.mockReset().mockResolvedValue([film])
  saveTodo.mockReset().mockResolvedValue('saved')
  todoRefusals.mockReset().mockReturnValue([])
  clearTodoRefusals.mockReset()
})

const show = () => within(screen.getByRole('group', { name: 'Show' }))

test('one screen, no tabs (21.12): 4 list buttons, opens on Tasks; the hero shows the to-dos', async () => {
  render(<Lists />)
  await screen.findByText('Film A')
  expect(screen.queryByRole('tab')).toBeNull()
  await waitFor(() => expect(show().getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Tasks 1', 'Test Partner 0', 'Recommendations 0', 'Groceries 1']))
  expect(show().getByRole('button', { name: /^Tasks/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getAllByRole('img').map((i) => i.getAttribute('aria-label'))).toContain('Groceries: 83%') // 4th ring: 1 to buy
  expect(document.querySelector('.lists__hero')).toHaveTextContent('To-dos')
})

test('#/lists/groceries opens Groceries: its add bar, then the 4 buttons, then the list; the hero stays To-dos', async () => {
  render(<Lists tab="groceries" />)
  await screen.findAllByText('Test apples')
  expect(show().getByRole('button', { name: /^Groceries/ })).toHaveAttribute('aria-pressed', 'true')
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter')
  expect(screen.queryByLabelText('Add a to-do')).toBeNull()
  expect(bar.compareDocumentPosition(screen.getByRole('group', { name: 'Show' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(document.querySelector('.lists__hero')).toHaveTextContent('To-dos')
  expect(document.querySelector('.lists__hero')).not.toHaveTextContent('to buy')
  expect(screen.queryByRole('switch')).toBeNull() // no shopping mode (20.12)
})

test('switching lists swaps the add bar; the route\'s add param is dropped after the first switch', async () => {
  render(<Lists tab="groceries" params={{ add: '1' }} />)
  const bar = await screen.findByPlaceholderText('Find or add an item, press Enter')
  await waitFor(() => expect(document.activeElement).toBe(bar))
  bar.blur()
  fireEvent.click(show().getByRole('button', { name: /^Tasks/ }))
  expect(await screen.findByText('Film A')).toBeInTheDocument()
  expect(screen.getByLabelText('Add a to-do')).toBeInTheDocument()
  expect(screen.queryByPlaceholderText('Find or add an item, press Enter')).toBeNull()
  fireEvent.click(show().getByRole('button', { name: /^Groceries/ }))
  const again = await screen.findByPlaceholderText('Find or add an item, press Enter')
  await new Promise((r) => setTimeout(r, 0))
  expect(document.activeElement).not.toBe(again)
})

test('the to-dos hero is drawn on the first render, ring empty (not full) while loading', async () => {
  const { render: paint } = await import('preact')
  listTodos.mockReturnValue(new Promise(() => {}))
  const host = document.createElement('div')
  document.body.appendChild(host)
  try {
    paint(<Lists tab="groceries" />, host) // no act: effects have not run yet
    const card = host.querySelector('.lists__hero .groc-head')
    expect(card).toHaveTextContent('To-dos')
    expect(card!.querySelector('[role="img"]')).toHaveAttribute('aria-label', 'To-dos left: 0%')
  } finally {
    paint(null, host)
    host.remove()
  }
})

test('refused saves shown with Dismiss', async () => {
  const gMsg = 'new row for relation "grocery_item" violates check constraint "grocery_item_qty_check"'
  const tMsg = 'value too long for type character varying(200)'
  render(<Lists tab="groceries" />)
  await screen.findAllByText('Test apples')
  expect(screen.queryByText('Not saved:')).toBeNull()
  // A refusal arrives with the next lists change.
  groceryRefusals.mockReturnValue([gMsg])
  todoRefusals.mockReturnValue([tMsg])
  act(() => { window.dispatchEvent(new Event('lists:changed')) })
  const box = await screen.findByText('Not saved:').then((el) => el.closest('[role="alert"]') as HTMLElement)
  expect(box).not.toBeNull()
  expect(within(box).getByText(gMsg)).toBeInTheDocument()
  expect(within(box).getByText(tMsg)).toBeInTheDocument()
  // Shown on the to-do lists as well.
  fireEvent.click(show().getByRole('button', { name: /^Tasks/ }))
  await screen.findByText('Film A')
  expect(screen.getByText('Not saved:')).toBeInTheDocument()
  clearGroceryRefusals.mockImplementation(() => groceryRefusals.mockReturnValue([]))
  clearTodoRefusals.mockImplementation(() => todoRefusals.mockReturnValue([]))
  fireEvent.click(within(screen.getByText('Not saved:').closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Dismiss' }))
  expect(clearGroceryRefusals).toHaveBeenCalledTimes(1)
  expect(clearTodoRefusals).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('Not saved:')).toBeNull()
})

test('21.12: #/lists/recommendations and #/lists/partner open that list (links from Today)', async () => {
  const first = render(<Lists tab="recommendations" />)
  expect(show().getByRole('button', { name: /^Recommendations/ })).toHaveAttribute('aria-pressed', 'true')
  first.unmount()
  render(<Lists tab="partner" />)
  expect(show().getByRole('button', { name: /^Test Partner/ })).toHaveAttribute('aria-pressed', 'true')
})
