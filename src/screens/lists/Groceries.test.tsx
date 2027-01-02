import { vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import type { Group, Item, TripLine } from '../../lists/groceries'

const loadGroceries = vi.hoisted(() => vi.fn())
const saveItem = vi.hoisted(() => vi.fn())
const deleteItem = vi.hoisted(() => vi.fn())
const saveGroup = vi.hoisted(() => vi.fn())
const deleteGroup = vi.hoisted(() => vi.fn())
const saveTick = vi.hoisted(() => vi.fn())
const saveUntick = vi.hoisted(() => vi.fn())
const runAutoAdd = vi.hoisted(() => vi.fn())
const peekGroceries = vi.hoisted(() => vi.fn())
vi.mock('../../data/groceries', () => ({
  loadGroceries, peekGroceries, saveItem, deleteItem, saveGroup, deleteGroup, saveTick, saveUntick, runAutoAdd,
  groceryRefusals: () => [], clearGroceryRefusals: () => {},
}))
import { Groceries } from './Groceries'

// Made-up catalog: three aisles, two how-often groups.
const g = (id: string, kind: Group['kind'], name: string, position: number): Group => ({ id, kind, name, position })
const groups: Group[] = [
  g('c-a', 'category', 'Test aisle A', 1),
  g('c-b', 'category', 'Test aisle B', 2),
  g('c-c', 'category', 'Test aisle C', 3),
  g('f-1', 'frequency', 'Always buy', 1),
  g('f-2', 'frequency', 'When needed', 2),
]
const it = (id: string, name: string, category_id: string, position: number, qty = 0, extra: Partial<Item> = {}): Item =>
  ({ id, name, category_id, frequency_id: 'f-2', position, qty, auto_added: false, ...extra })
let items: Item[]
let lines: TripLine[]

beforeEach(() => {
  localStorage.clear()
  items = [
    it('i1', 'Test apples', 'c-a', 1, 0, { frequency_id: 'f-1' }),
    it('i2', 'Test pears', 'c-a', 2, 3, { auto_added: true }),
    it('i3', 'Test bread', 'c-b', 3, 1, { auto_added: true }),
  ]
  lines = []
  loadGroceries.mockReset().mockImplementation(async () => ({ groups, items, lines, autoaddWeek: '2026-12-19' }))
  saveItem.mockReset().mockResolvedValue('saved')
  deleteItem.mockReset().mockResolvedValue('saved')
  saveGroup.mockReset().mockResolvedValue('saved')
  deleteGroup.mockReset().mockResolvedValue('saved')
  saveTick.mockReset().mockResolvedValue('saved')
  saveUntick.mockReset().mockResolvedValue('saved')
  runAutoAdd.mockReset().mockResolvedValue(0)
  peekGroceries.mockReset().mockReturnValue(null)
})

const show = async (props: Partial<Parameters<typeof Groceries>[0]> = {}) => {
  render(<Groceries {...props} />)
  await screen.findByTestId('repository') // drawn once the list has loaded (its items stay hidden until a category is tapped)
}
/** 20.12 round 4: the repository shows one category at a time, after its toggle is tapped. */
const openCat = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Repository category' })).getByRole('button', { name: new RegExp(`^${name} \\d+$`) }))
const row = (name: string) => screen.getByText(name).closest('[data-item]') as HTMLElement
const repo = () => within(screen.getByTestId('repository'))
const repoRow = (name: string) => repo().getByText(name).closest('[data-repo]') as HTMLElement
const cur = () => within(screen.getByTestId('current-list'))
/** The add bar is a form: the keyboard's Enter / Go submits it (Android keyboards may send no Enter key event). */
const enter = (input: HTMLElement) => fireEvent.submit(input.closest('form') as HTMLFormElement)

test('repository: one toggle per category, none on, nothing listed; no how-often control (20.12 round 4)', async () => {
  await show()
  const toggles = within(screen.getByRole('group', { name: 'Repository category' })).getAllByRole('button')
  // 20.12: each toggle shows how many items its category holds.
  expect(toggles.map((b) => b.textContent)).toEqual(['Test aisle A 2', 'Test aisle B 1', 'Test aisle C 0', '✎'])
  for (const t of toggles.slice(0, 3)) expect(t).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByRole('button', { name: /how often/i })).toBeNull()
  expect(screen.queryByText(/always buy/i)).toBeNull()
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['On the list2 to buy', 'Repository'])
  expect(repo().queryByText('Test apples')).toBeNull()
})

test('a toggle shows only that category; tapping it again hides it; another one switches', async () => {
  await show()
  openCat('Test aisle A')
  expect(screen.getByRole('button', { name: /^Test aisle A \d+$/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['On the list2 to buy', 'Repository', 'Test aisle A'])
  expect(repo().getByText('Test apples')).toBeInTheDocument()
  expect(repo().queryByText('Test bread')).toBeNull()
  openCat('Test aisle B')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['On the list2 to buy', 'Repository', 'Test aisle B'])
  expect(repo().getByText('Test bread')).toBeInTheDocument()
  openCat('Test aisle B')
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2)
  expect(screen.getByRole('button', { name: /^Test aisle B \d+$/ })).toHaveAttribute('aria-pressed', 'false')
})

test('an empty category says so; no "New item in" box anywhere; no send button; no Uncategorized text', async () => {
  await show()
  openCat('Test aisle C')
  expect(screen.getByText('nothing yet')).toBeInTheDocument()
  expect(screen.getByText('No items yet. Type one above and press Enter.')).toBeInTheDocument()
  expect(screen.queryByPlaceholderText(/New item in/)).toBeNull()
  expect(screen.queryByRole('button', { name: /send/i })).toBeNull()
  expect(document.body.textContent).not.toMatch(/uncategori[sz]ed/i)
})

test('Enter in top bar with a new name asks for its category; one tap adds it (20.12 round 4)', async () => {
  await show()
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter')
  fireEvent.input(bar, { target: { value: '  Test   kumquat ' } })
  enter(bar)
  const dialog = screen.getByRole('dialog', { name: 'Which category?' })
  expect(within(dialog).getByText('Test kumquat')).toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: 'Confirm' })).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Test aisle C' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(1))
  expect(saveItem.mock.calls[0][0]).toMatchObject({ name: 'Test kumquat', category_id: 'c-c', frequency_id: 'f-2', qty: 1, auto_added: false })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect((bar as HTMLInputElement).value).toBe('')
  expect(cur().getByText('Test kumquat')).toBeInTheDocument()
  openCat('Test aisle C')
  expect(within(repoRow('Test kumquat')).getByText('1')).toBeInTheDocument()
})

test('Enter reads the field itself, even when the last keystroke has not reached the screen yet', async () => {
  await show()
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter') as HTMLInputElement
  bar.value = 'Test kumquat' // no input event: like an Android keyboard still composing the word
  enter(bar)
  expect(within(screen.getByRole('dialog', { name: 'Which category?' })).getByText('Test kumquat')).toBeInTheDocument()
})

test('the category pop-up cancels on Escape and saves nothing', async () => {
  await show()
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter')
  fireEvent.input(bar, { target: { value: 'Test kumquat' } })
  enter(bar)
  expect(screen.getByRole('dialog', { name: 'Which category?' })).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(saveItem).not.toHaveBeenCalled()
  expect((bar as HTMLInputElement).value).toBe('Test kumquat')
})

test('a typo or plural shows the existing item to tap instead of a new one', async () => {
  await show()
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter')
  fireEvent.input(bar, { target: { value: 'test pear' } })
  fireEvent.click(within(screen.getByRole('group', { name: 'Suggestions' })).getByRole('button', { name: /Test pears/ }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(1))
  expect(saveItem.mock.calls[0][0]).toMatchObject({ id: 'i2', qty: 4 })
  fireEvent.input(bar, { target: { value: 'tset aples' } })
  expect(within(screen.getByRole('group', { name: 'Suggestions' })).getByRole('button', { name: /Test apples/ })).toBeInTheDocument()
})

test('top bar suggests from the catalog; Enter on a known name adds 1', async () => {
  await show()
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter')
  fireEvent.input(bar, { target: { value: 'pea' } })
  const sugg = screen.getByRole('group', { name: 'Suggestions' })
  expect(within(sugg).getByRole('button', { name: /Test pears/ })).toHaveTextContent('Test aisle A · on list ×3')
  fireEvent.input(bar, { target: { value: 'TEST pears' } })
  enter(bar)
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(1))
  expect(saveItem.mock.calls[0][0]).toMatchObject({ id: 'i2', qty: 4 })
  expect((bar as HTMLInputElement).value).toBe('')
})

test('+ then − changes quantity; items at 0 show − 0 + too', async () => {
  await show()
  openCat('Test aisle A')
  expect(within(repoRow('Test apples')).getByText('0')).toBeInTheDocument()
  fireEvent.click(repo().getByRole('button', { name: 'One more Test apples' }))
  expect(within(repoRow('Test apples')).getByText('1')).toBeInTheDocument()
  fireEvent.click(repo().getByRole('button', { name: 'One more Test apples' }))
  expect(within(repoRow('Test apples')).getByText('2')).toBeInTheDocument()
  fireEvent.click(repo().getByRole('button', { name: 'One less Test apples' }))
  expect(within(repoRow('Test apples')).getByText('1')).toBeInTheDocument()
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(3))
  expect(saveItem.mock.calls.map((c) => c[0].qty)).toEqual([1, 2, 1])
})

test('no always-buy marker or legend (20.12)', async () => {
  await show()
  openCat('Test aisle A')
  expect(within(repoRow('Test apples')).queryByLabelText('Always buy')).toBeNull()
})

test('auto-added count shows in the header (P4.3 display)', async () => {
  await show()
  expect(runAutoAdd).toHaveBeenCalledTimes(1)
  expect(runAutoAdd.mock.invocationCallOrder[0]).toBeLessThan(loadGroceries.mock.invocationCallOrder[0])
  expect(document.querySelector('.groc-head__title')).toHaveTextContent('2 to buy')
  expect(screen.getByText('2 added automatically')).toBeInTheDocument()
  expect(screen.getByText(/^Next trip · \w{3} \d{1,2} \w{3} \d{4}$/)).toBeInTheDocument()
})

// --- 20.12: checkbox ticks, row edits, archive at the very bottom ---
const H = 3_600_000
const line = (id: string, item: Item, qty: number, hoursAgo: number): TripLine => {
  const at = new Date(Date.now() - hoursAgo * H).toISOString()
  return { id, item_id: item.id, name: item.name, qty, bought_at: at, day: at.slice(0, 10) }
}
const archive = () => screen.getByRole('button', { name: /^Archive · \d+/ })

// --- 2.01.2027: Prepare / Shop ---
const mode = (name: 'Prepare' | 'Shop') => screen.getByRole('button', { name })
const names = () => [...screen.getByTestId('current-list').querySelectorAll('.gl-row')]
  .map((r) => `${r.classList.contains('is-bought') ? 'x ' : ''}${r.querySelector('.gl-row__name')!.textContent}`)

test('the list follows the repository: category order, then the order inside each category', async () => {
  items = [it('i9', 'A last', 'c-c', 1, 1), it('i8', 'B second', 'c-a', 9, 1), it('i7', 'Z first', 'c-a', 2, 1), it('i6', 'C middle', 'c-b', 5, 1)]
  await show()
  expect(names()).toEqual(['Z first', 'B second', 'C middle', 'A last'])
})

test('Shop: ticked rows stay, crossed out, under what is left, both in repository order; untick moves them back', async () => {
  items = [it('i1', 'Test apples', 'c-a', 1, 1), it('i2', 'Test pears', 'c-a', 2, 3), it('i3', 'Test bread', 'c-b', 3, 1)]
  await show()
  expect(mode('Prepare')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(mode('Shop'))
  expect(screen.queryByPlaceholderText('Find or add an item, press Enter')).toBeNull()
  expect(screen.queryByTestId('repository')).toBeNull()
  expect(cur().queryByRole('button', { name: /^One (more|less)/ })).toBeNull()
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test pears' }))
  expect(names()).toEqual(['Test apples', 'Test bread', 'x Test pears'])
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test apples' }))
  expect(names()).toEqual(['Test bread', 'x Test apples', 'x Test pears'])
  await waitFor(() => expect(saveTick).toHaveBeenCalledTimes(2))
  fireEvent.click(cur().getByRole('button', { name: 'Untick Test pears' }))
  expect(names()).toEqual(['Test pears', 'Test bread', 'x Test apples'])
  await waitFor(() => expect(saveUntick.mock.calls[0][1]).toMatchObject({ id: 'i2', qty: 3 }))
  // Back to Prepare: what was bought is off the list, in the archive.
  fireEvent.click(mode('Prepare'))
  expect(names()).toEqual(['Test pears', 'Test bread'])
  expect(archive()).toHaveTextContent('Archive · 1')
})

test('Shop survives the app being closed the same day, not the next day; older ticks are not shown', async () => {
  lines = [line('l1', items[0], 1, 3 * 24)]
  await show()
  fireEvent.click(mode('Shop'))
  cleanup()
  render(<Groceries />)
  await screen.findByTestId('current-list')
  expect(mode('Shop')).toHaveAttribute('aria-pressed', 'true')
  expect(names()).toEqual(['Test pears', 'Test bread'])
  cleanup()
  localStorage.setItem('groceries:shop-day', '2026-01-01')
  await show()
  expect(mode('Prepare')).toHaveAttribute('aria-pressed', 'true')
})

test('a link to add an item leaves Shop and focuses the add bar', async () => {
  await show()
  fireEvent.click(mode('Shop'))
  cleanup()
  render(<Groceries params={{ add: '1' }} />)
  await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText('Find or add an item, press Enter')))
})

test('Prepare has no checkbox, on the list or in the archive; only Shop ticks (2.01.2027)', async () => {
  lines = [line('l1', items[0], 2, 3)]
  await show()
  fireEvent.click(archive())
  expect(screen.queryByRole('button', { name: /^(Tick off|Untick) / })).toBeNull()
  expect(document.querySelector('.cb')).toBeNull()
  fireEvent.click(mode('Shop'))
  expect(cur().getAllByRole('button', { name: /^Tick off / })).toHaveLength(2)
  // The box is the last thing in the row.
  for (const r of screen.getByTestId('current-list').querySelectorAll('.gl-row')) expect(r.lastElementChild).toHaveClass('cb')
})

test('the checkbox ticks: line + item saved, "Bought · Undo" puts it back', async () => {
  await show()
  fireEvent.click(mode('Shop'))
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test pears' }))
  expect(names()).toEqual(['Test bread', 'x Test pears'])
  await waitFor(() => expect(saveTick).toHaveBeenCalledTimes(1))
  const [sent, item] = saveTick.mock.calls[0] as [TripLine, Item]
  expect(sent).toMatchObject({ item_id: 'i2', name: 'Test pears', qty: 3 })
  expect(item).toMatchObject({ id: 'i2', qty: 0, auto_added: false })
  expect(document.querySelector('.groc-head__title')).toHaveTextContent('1 to buy')
  expect(screen.getByRole('status')).toHaveTextContent('Bought · Undo')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(names()).toEqual(['Test pears', 'Test bread'])
  await waitFor(() => expect(saveUntick).toHaveBeenCalledTimes(1))
  expect(saveUntick.mock.calls[0][0]).toMatchObject({ id: sent.id })
  expect(saveUntick.mock.calls[0][1]).toMatchObject({ id: 'i2', qty: 3 })
  fireEvent.click(mode('Prepare'))
  expect(archive()).toHaveTextContent('Archive · 0')
})

test('tapping the row body opens the edit sheet and does not tick; the sheet edits the quantity', async () => {
  await show()
  fireEvent.click(cur().getByRole('button', { name: /^Test pears/ }))
  const dialog = screen.getByRole('dialog', { name: 'Item' })
  expect(saveTick).not.toHaveBeenCalled()
  expect(within(dialog).queryByLabelText(/deadline/i)).toBeNull()
  fireEvent.input(within(dialog).getByLabelText('Quantity'), { target: { value: '5' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'i2', qty: 5 })))
  expect(within(row('Test pears')).getByText('5')).toBeInTheDocument()
})

test('the sheet refuses a quantity outside 0 to 99', async () => {
  await show()
  fireEvent.click(cur().getByRole('button', { name: /^Test pears/ }))
  const dialog = screen.getByRole('dialog', { name: 'Item' })
  fireEvent.input(within(dialog).getByLabelText('Quantity'), { target: { value: '120' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Quantity: 0 to 99')
  expect(saveItem).not.toHaveBeenCalled()
})

test('archive: collapsed at the very bottom; 3 sections by tick time; rows crossed out with ×qty and "ticked …"', async () => {
  lines = [line('l1', items[0], 2, 3), line('l2', items[0], 1, 3 * 24), line('l3', items[2], 4, 10 * 24), line('l4', items[2], 1, 31 * 24)]
  await show()
  const toggle = archive()
  expect(toggle).toHaveTextContent('Archive · 3')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByTestId('repository').compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.queryByText('Last 24 hours')).toBeNull()
  fireEvent.click(toggle)
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Last 24 hours1', 'Last 7 days1', 'Last month1'])
  const first = screen.getByText('ticked 3 h ago').closest('.groc-arch') as HTMLElement
  expect(within(first).getByText('Test apples')).toHaveClass('arch__name')
  expect(within(first).getByText('×2')).toBeInTheDocument()
  expect(within(first).getByRole('button', { name: 'Put Test apples back on the list' })).toBeInTheDocument()
  expect(screen.getAllByText(/^ticked \w{3} \d{1,2} \w{3} \d{4}$/)).toHaveLength(2)
  // The archive is the last thing in the screen.
  const all = [...document.querySelectorAll('.groc > *')]
  expect(all.at(-1)).toHaveClass('arch')
})

test('+ in the archive: the line goes, its quantity goes back on the list (added to what is there)', async () => {
  lines = [line('l1', items[0], 2, 3), line('l2', items[1], 4, 30)]
  await show()
  fireEvent.click(archive())
  fireEvent.click(screen.getByRole('button', { name: 'Put Test apples back on the list' }))
  expect(cur().getByText('Test apples')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Put Test pears back on the list' })) // pears are already on the list ×3
  await waitFor(() => expect(saveUntick).toHaveBeenCalledTimes(2))
  expect(saveUntick.mock.calls.map((c) => [c[0].id, c[1].id, c[1].qty])).toEqual([['l1', 'i1', 2], ['l2', 'i2', 7]])
  expect(within(row('Test pears')).getByText('7')).toBeInTheDocument()
  expect(archive()).toHaveTextContent('Archive · 0')
})

test('a line of a deleted item has no + to put it back', async () => {
  lines = [{ ...line('l1', items[0], 2, 3), item_id: null, name: 'Test gone' }]
  await show()
  fireEvent.click(archive())
  const r = screen.getByText('Test gone').closest('.groc-arch') as HTMLElement
  expect(within(r).queryByRole('button')).toBeNull()
})

test('the same item ticked twice = two archive rows', async () => {
  await show()
  fireEvent.click(mode('Shop'))
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test pears' }))
  fireEvent.click(mode('Prepare'))
  openCat('Test aisle A')
  fireEvent.click(repo().getByRole('button', { name: 'One more Test pears' }))
  fireEvent.click(mode('Shop'))
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test pears' }))
  await waitFor(() => expect(saveTick).toHaveBeenCalledTimes(2))
  expect(saveTick.mock.calls[0][0].id).not.toBe(saveTick.mock.calls[1][0].id)
  fireEvent.click(mode('Prepare'))
  expect(archive()).toHaveTextContent('Archive · 2')
})

test('hero ring = 5 / (5 + items to buy): 2 → 71%, 0 → 100%', async () => {
  await show()
  expect(screen.getByRole('img', { name: 'Groceries left: 71%' })).toBeInTheDocument()
  fireEvent.click(mode('Shop'))
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test pears' }))
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test bread' }))
  expect(screen.getByRole('img', { name: 'Groceries left: 100%' })).toBeInTheDocument()
  expect(document.querySelector('.groc-head__title')).toHaveTextContent('0 to buy')
})

test('tap a name opens the item sheet; rename and delete', async () => {
  await show()
  openCat('Test aisle A')
  fireEvent.click(screen.getByRole('button', { name: 'Test pears' }))
  const dialog = screen.getByRole('dialog', { name: 'Item' })
  fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Test nashi' } })
  fireEvent.change(within(dialog).getByLabelText('Category'), { target: { value: 'c-c' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'i2', name: 'Test nashi', category_id: 'c-c' })))
  expect(screen.queryByRole('dialog')).toBeNull()
  openCat('Test aisle C')
  fireEvent.click(screen.getByRole('button', { name: 'Test nashi' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(deleteItem).toHaveBeenCalledWith('i2'))
  expect(screen.queryByText('Test nashi')).toBeNull()
})

test('item sheet closes on Escape', async () => {
  await show()
  openCat('Test aisle A')
  fireEvent.click(screen.getByRole('button', { name: 'Test pears' }))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('group editor refuses deleting a non-empty category with the reason', async () => {
  await show()
  fireEvent.click(screen.getByRole('button', { name: 'Add or edit categories' }))
  const dialog = screen.getByRole('dialog', { name: 'Categories' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Test aisle A' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Move its 2 items first')
  expect(deleteGroup).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Test aisle C' }))
  await waitFor(() => expect(deleteGroup).toHaveBeenCalledWith('c-c'))
})

test('group editor adds, renames and moves', async () => {
  await show()
  fireEvent.click(screen.getByRole('button', { name: 'Add or edit categories' }))
  const dialog = screen.getByRole('dialog', { name: 'Categories' })
  const add = within(dialog).getByPlaceholderText('+ New category')
  fireEvent.input(add, { target: { value: 'Test aisle D' } })
  fireEvent.keyDown(add, { key: 'Enter' })
  await waitFor(() => expect(saveGroup).toHaveBeenCalledWith(expect.objectContaining({ kind: 'category', name: 'Test aisle D', position: 4 })))
  const name = within(dialog).getByDisplayValue('Test aisle C')
  fireEvent.input(name, { target: { value: 'Test aisle Z' } })
  fireEvent.blur(name)
  await waitFor(() => expect(saveGroup).toHaveBeenCalledWith({ id: 'c-c', kind: 'category', name: 'Test aisle Z', position: 3 }))
  saveGroup.mockClear()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move Test aisle Z up' }))
  await waitFor(() => expect(saveGroup).toHaveBeenCalledTimes(2))
  expect(saveGroup.mock.calls.map((c) => [c[0].id, c[0].position]).sort()).toEqual([['c-b', 3], ['c-c', 2]])
})

test('server errors show word for word', async () => {
  saveItem.mockRejectedValue(new Error('new row for relation "grocery_item" violates check constraint "grocery_item_qty_check"'))
  await show()
  openCat('Test aisle A')
  fireEvent.click(screen.getByRole('button', { name: 'One more Test apples' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/^new row for relation "grocery_item" violates check constraint "grocery_item_qty_check"$/)
})

test('add=1 focuses the add bar', async () => {
  await show({ params: { add: '1' } })
  await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText('Find or add an item, press Enter')))
})

test('the add bar has no + icon (F1, 20.12)', async () => {
  await show()
  expect(screen.getByPlaceholderText('Find or add an item, press Enter').closest('form')!.querySelector('svg')).toBeNull()
})

test('item=<id> outlines that item', async () => {
  await show({ params: { item: 'i3' } })
  await waitFor(() => expect(document.querySelector('[data-item="i3"]')).toHaveClass('is-flash'))
})

test('item=<id> of an item not on the list opens its category to show it', async () => {
  await show({ params: { item: 'i1' } })
  await waitFor(() => expect(document.querySelector('[data-repo="i1"]')).toHaveClass('is-flash'))
  expect(screen.getByRole('button', { name: /^Test aisle A \d+$/ })).toHaveAttribute('aria-pressed', 'true')
})

// --- saved copy first ---

const settle = () => new Promise((r) => setTimeout(r, 0))
const comeBack = () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  document.dispatchEvent(new Event('visibilitychange'))
}

test('paints the saved list before the server answers', () => {
  peekGroceries.mockReturnValue({ groups, items, lines: [], autoaddWeek: '2026-12-19' })
  loadGroceries.mockReturnValue(new Promise(() => {}))
  render(<Groceries />)
  expect(screen.getByText('Test pears')).toBeInTheDocument()
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('refreshes when the app returns to the front', async () => {
  await show()
  items = [...items, it('i4', 'Test milk', 'c-b', 4, 2)]
  comeBack()
  expect((await screen.findAllByText('Test milk')).length).toBeGreaterThan(0)
})

const withMilk = () => ({ groups, items: [...items, it('i4', 'Test milk', 'c-b', 4, 2)], lines: [], autoaddWeek: '2026-12-19' })

test('a save made elsewhere in the app shows at once, without the network', async () => {
  await show()
  const calls = loadGroceries.mock.calls.length
  peekGroceries.mockReturnValue(withMilk())
  window.dispatchEvent(new Event('lists:changed'))
  expect((await screen.findAllByText('Test milk')).length).toBeGreaterThan(0)
  expect(loadGroceries.mock.calls.length).toBe(calls)
})

test('a save made elsewhere while one of its own is out shows once that one is back', async () => {
  await show()
  let saved!: (v: string) => void
  saveItem.mockReturnValueOnce(new Promise((r) => { saved = r }))
  fireEvent.click(cur().getByRole('button', { name: 'One more Test pears' }))
  peekGroceries.mockReturnValue(withMilk())
  window.dispatchEvent(new Event('lists:changed'))
  saved('saved')
  expect((await screen.findAllByText('Test milk')).length).toBeGreaterThan(0)
})

test('an answer that lands while a save is out does not undo the tick', async () => {
  await show()
  fireEvent.click(mode('Shop'))
  let land!: (v: unknown) => void
  loadGroceries.mockReturnValueOnce(new Promise((r) => { land = r }))
  comeBack() // a refresh starts: the server still has the pears on the list
  let saved!: (v: string) => void
  saveTick.mockReturnValueOnce(new Promise((r) => { saved = r }))
  fireEvent.click(cur().getByRole('button', { name: 'Tick off Test pears' }))
  expect(names()).toEqual(['Test bread', 'x Test pears'])
  land({ groups, items, lines: [], autoaddWeek: '2026-12-19' })
  await settle()
  expect(names()).toEqual(['Test bread', 'x Test pears'])
  const calls = loadGroceries.mock.calls.length
  items = items.map((i) => (i.id === 'i2' ? { ...i, qty: 0 } : i))
  lines = [line('l-sent', items[1], 3, 0)]
  saved('saved')
  await waitFor(() => expect(loadGroceries.mock.calls.length).toBe(calls + 1)) // the skipped refresh is made up
  fireEvent.click(mode('Prepare'))
  expect(cur().queryByText('Test pears')).toBeNull()
  expect(archive()).toHaveTextContent('Archive · 1')
})

test('its own saves do not make it reload', async () => {
  await show()
  const calls = loadGroceries.mock.calls.length
  saveItem.mockImplementationOnce(async () => { window.dispatchEvent(new Event('lists:changed')); return 'saved' })
  fireEvent.click(cur().getByRole('button', { name: 'One more Test pears' }))
  await settle()
  expect(saveItem).toHaveBeenCalledTimes(1)
  expect(loadGroceries.mock.calls.length).toBe(calls)
})

test('manual add clears auto_added', async () => {
  items = [it('i1', 'Test apples', 'c-a', 1), it('i3', 'Test bread', 'c-b', 3, 1, { auto_added: true }), it('i4', 'Test milk', 'c-b', 4, 0, { auto_added: true })]
  await show()
  expect(screen.getByText('1 added automatically')).toBeInTheDocument()
  // Taken to 0 by hand: no longer an automatic item.
  fireEvent.click(cur().getByRole('button', { name: 'One less Test bread' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(1))
  expect(saveItem.mock.calls[0][0]).toMatchObject({ id: 'i3', qty: 0, auto_added: false })
  // Added by hand from 0: not automatic either.
  openCat('Test aisle B')
  fireEvent.click(repo().getByRole('button', { name: 'One more Test milk' }))
  fireEvent.click(repo().getByRole('button', { name: 'One more Test bread' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledTimes(3))
  expect(saveItem.mock.calls[1][0]).toMatchObject({ id: 'i4', qty: 1, auto_added: false })
  expect(saveItem.mock.calls[2][0]).toMatchObject({ id: 'i3', qty: 1, auto_added: false })
  expect(document.querySelector('.groc-head__title')).toHaveTextContent('2 to buy')
  expect(screen.queryByText(/added automatically/)).toBeNull()
})

test('focus returns to the ✎ button after closing the category editor', async () => {
  await show()
  const edit = screen.getByRole('button', { name: 'Add or edit categories' })
  fireEvent.click(edit)
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Categories' })).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(document.activeElement).toBe(edit))
})

test('focus goes to the add bar after deleting a grocery item, to the name after moving one', async () => {
  await show()
  openCat('Test aisle B')
  fireEvent.click(repo().getByRole('button', { name: 'Test bread' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(screen.getByPlaceholderText('Find or add an item, press Enter')))
  openCat('Test aisle A')
  fireEvent.click(repo().getByRole('button', { name: 'Test pears' }))
  const dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Category'), { target: { value: 'c-c' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-item="i2"] .groc-row__name')))
})

test('grocery name button fills the left part of the row', async () => {
  // CSS is not loaded in jsdom, so read the rule from the file (the test build has no Node types).
  const fsName: string = 'node:fs'
  const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (p: string, enc: string) => string }
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd()
  const css = readFileSync(`${cwd}/src/screens/lists/groceries.css`, 'utf8')
  const rule = css.match(/\.groc-row__name\s*\{([^}]*)\}/)?.[1] ?? ''
  expect(rule).toMatch(/(^|;|\s)flex:\s*1(\s|;)/)
  expect(rule).toMatch(/min-width:\s*44px/)
})

// --- F7: order and swipe ---

test('F7 order: hero, add bar, current list (qty > 0, category in grey, − qty +), then the repository', async () => {
  await show()
  const list = screen.getByTestId('current-list')
  const bar = screen.getByPlaceholderText('Find or add an item, press Enter')
  expect(bar.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(list.compareDocumentPosition(screen.getByTestId('repository')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect([...list.querySelectorAll('.gl-row__name')].map((n) => n.textContent)).toEqual(['Test pears', 'Test bread']) // the repository's order, not A to Z (2.01.2027)
  expect(within(list.querySelector('[data-item="i2"]') as HTMLElement).getByText('Test aisle A')).toHaveClass('gl-row__cat')
  expect(cur().getByRole('button', { name: 'One less Test pears' })).toBeInTheDocument()
  expect(cur().queryByText('Test apples')).toBeNull()
})

const swipeOpen = (el: HTMLElement) => {
  fireEvent.pointerDown(el, { button: 0, clientX: 300, clientY: 10, pointerId: 1 })
  fireEvent.pointerMove(el, { clientX: 200, clientY: 12, pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: 200, clientY: 12, pointerId: 1 })
}

test('F7 swipe on the current list: Trash takes it off (qty 0, stays in the repository); Undo puts it back', async () => {
  await show()
  const sw = (cur().getByText('Test pears').closest('[data-testid="swipe-row"]')) as HTMLElement
  swipeOpen(sw)
  fireEvent.click(cur().getByRole('button', { name: 'Trash Test pears' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'i2', qty: 0 })))
  expect(cur().queryByText('Test pears')).toBeNull()
  openCat('Test aisle A')
  expect(repo().getByText('Test pears')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveItem).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'i2', qty: 3, auto_added: true })))
  expect(cur().getByText('Test pears')).toBeInTheDocument()
})

test('F7 swipe in the repository: Trash deletes; Undo saves it back; Edit opens the sheet', async () => {
  await show()
  openCat('Test aisle A')
  swipeOpen(repoRow('Test apples').closest('[data-testid="swipe-row"]') as HTMLElement)
  fireEvent.click(repo().getByRole('button', { name: 'Trash Test apples' }))
  await waitFor(() => expect(deleteItem).toHaveBeenCalledWith('i1'))
  expect(screen.queryByText('Test apples')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1', name: 'Test apples', qty: 0 })))
  swipeOpen(repoRow('Test apples').closest('[data-testid="swipe-row"]') as HTMLElement)
  fireEvent.click(repo().getByRole('button', { name: 'Edit Test apples' }))
  expect(screen.getByRole('dialog', { name: 'Item' })).toBeInTheDocument()
})
