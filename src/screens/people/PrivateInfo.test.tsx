import { vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'

// Made-up values: not real IBANs.
const LINES = [
  { id: 'p1', label: 'IBAN · Test bank', value: 'RO00 TEST 0000 0000 0000 0001', position: 1, created_at: '2026-12-20T10:00:00.000Z' },
  { id: 'p2', label: 'Home address', value: '', position: 2, created_at: '2026-12-20T10:00:00.000Z' },
]
const listPrivate = vi.hoisted(() => vi.fn())
const savePrivate = vi.hoisted(() => vi.fn())
const deletePrivate = vi.hoisted(() => vi.fn())
vi.mock('../../data/myPrivate', async (original) => ({
  ...(await original<typeof import('../../data/myPrivate')>()), peekPrivate: () => null, listPrivate, savePrivate, deletePrivate,
}))
// Settings come from the device copy only (no server in tests).
vi.mock('../../data/settings', async (original) => {
  const real = await original<typeof import('../../data/settings')>()
  return { ...real, loadSettings: () => Promise.resolve(real.peekSettings()) }
})
import { GENERIC_SUGGESTED, PrivateInfo } from './PrivateInfo'
import { Goals, splitGoals, splitName } from './Goals'
import { Values } from './Values'

const writeText = vi.fn()
beforeEach(() => {
  localStorage.removeItem('cache:settings')
  listPrivate.mockReset().mockResolvedValue(LINES)
  savePrivate.mockReset().mockResolvedValue('saved')
  deletePrivate.mockReset().mockResolvedValue('saved')
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
})
const setHidden = (v: boolean) => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') })

test('values stay hidden until the switch is on; Copy copies; hiding the app turns it off', async () => {
  const say = vi.fn()
  render(<PrivateInfo say={say} />)
  const sw = screen.getByRole('switch', { name: /Private info/ })
  expect(screen.queryByText(/RO00 TEST/)).toBeNull()
  fireEvent.click(sw)
  expect(sw).toHaveAttribute('aria-checked', 'true')
  expect(await screen.findByText('RO00 TEST 0000 0000 0000 0001')).toBeInTheDocument()
  expect(screen.getByText('Empty · tap to add')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Copy IBAN · Test bank' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('RO00 TEST 0000 0000 0000 0001'))
  expect(say).toHaveBeenCalledWith('IBAN · Test bank copied')
  setHidden(true)
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  setHidden(false)
  expect(sw).toHaveAttribute('aria-checked', 'false')
  expect(screen.queryByText(/RO00 TEST/)).toBeNull()
})

test('tap a line to edit its value', async () => {
  render(<PrivateInfo say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Private info/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Home address' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Value'), { target: { value: 'Test street 1, Testtown' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(savePrivate).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2', label: 'Home address', value: 'Test street 1, Testtown' })))
})

test('empty: one tap adds the suggested labels from settings, values empty', async () => {
  // Made-up labels.
  const labels = ['IBAN · Test bank (EUR)', 'Test address', 'Test locker code']
  localStorage.setItem('cache:settings', JSON.stringify({ private_suggested: labels }))
  listPrivate.mockResolvedValue([])
  render(<PrivateInfo say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Private info/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Start with suggested lines' }))
  await waitFor(() => expect(savePrivate).toHaveBeenCalledTimes(3))
  expect(savePrivate.mock.calls.map((c) => [c[0].label, c[0].value])).toEqual(labels.map((l) => [l, '']))
})

test('empty, no labels in settings: the generic labels are offered', async () => {
  listPrivate.mockResolvedValue([])
  render(<PrivateInfo say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Private info/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Start with suggested lines' }))
  await waitFor(() => expect(savePrivate).toHaveBeenCalledTimes(2))
  expect(savePrivate.mock.calls.map((c) => c[0].label)).toEqual(GENERIC_SUGGESTED)
})

test('the start button cannot add the labels twice', async () => {
  listPrivate.mockResolvedValue([])
  savePrivate.mockImplementation(() => new Promise(() => {}))
  render(<PrivateInfo say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Private info/ }))
  const start = await screen.findByRole('button', { name: 'Start with suggested lines' })
  fireEvent.click(start)
  fireEvent.click(start)
  expect(savePrivate).toHaveBeenCalledTimes(GENERIC_SUGGESTED.length)
})

// Made-up goals.
const GOALS = [
  { id: 'g5', label: '5-year goals', value: 'By 2099\n1. Alpha\n2. Beta\n3. Gamma\n4. Delta', position: 3, created_at: '2026-12-20T10:00:00.000Z' },
  { id: 'g1', label: '1-year goals', value: '1. Test goal', position: 4, created_at: '2026-12-20T10:00:00.000Z' },
]

test('goals: one switch, off by default and when the app is left; 1 year comes before 5 years', async () => {
  listPrivate.mockResolvedValue([...LINES, ...GOALS])
  render(<Goals say={() => {}} />)
  const sw = screen.getByRole('switch') // throws if there is more than one
  await act(async () => {})
  expect(screen.queryByText('Test goal')).toBeNull()
  fireEvent.click(sw)
  const rows = await screen.findAllByRole('button', { name: /^Edit/ })
  expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Edit 1-year goals', 'Edit 5-year goals'])
  setHidden(true)
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  setHidden(false)
  expect(sw).toHaveAttribute('aria-checked', 'false')
  expect(screen.queryByText('Test goal')).toBeNull()
})

test('goals: the first three stand out, the others sit below', async () => {
  listPrivate.mockResolvedValue(GOALS)
  const { container } = render(<Goals say={() => {}} />)
  fireEvent.click(screen.getByRole('switch'))
  await screen.findByText('Alpha')
  expect([...container.querySelectorAll('[aria-label="Edit 5-year goals"] .goal-top')].map((e) => e.textContent)).toEqual(['⭐Alpha', '⭐Beta', '⭐Gamma'])
  expect(container.querySelector('.goal-rest')).toHaveTextContent('4. Delta')
  expect(screen.getByText('5-year goals · By 2099')).toBeInTheDocument()
})

test('only the name of a goal is bold', async () => {
  listPrivate.mockResolvedValue([{ ...GOALS[1]!, value: '1. Time: at 10:00' }])
  const { container } = render(<Goals say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Goals/ }))
  await screen.findByText('Time:')
  expect(container.querySelector('.goal-top strong')).toHaveTextContent(/^Time:$/)
  expect(container.querySelector('.goal-top')).toHaveTextContent('Time: at 10:00')
  expect(splitName('No colon')).toEqual({ name: 'No colon', detail: '' })
})

test('goal text without numbers still shows in full', () => {
  expect(splitGoals('One\nTwo\nThree\nFour')).toEqual({ note: '', top: ['One', 'Two', 'Three'], rest: ['Four'] })
  expect(splitGoals('')).toEqual({ note: '', top: [], rest: [] })
})

test('goals do not show among the private lines', async () => {
  listPrivate.mockResolvedValue([...LINES, ...GOALS])
  render(<PrivateInfo say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Private info/ }))
  expect(await screen.findByText('Home address')).toBeInTheDocument()
  expect(screen.queryByText(/Test goal/)).toBeNull()
})

test('goals: an empty row saves a new text under its fixed label, after the other lines', async () => {
  listPrivate.mockResolvedValue([...LINES, GOALS[0]])
  render(<Goals say={() => {}} />)
  fireEvent.click(screen.getByRole('switch'))
  fireEvent.click(await screen.findByRole('button', { name: 'Edit 1-year goals' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).queryByLabelText('Label')).toBeNull()
  fireEvent.input(within(dialog).getByLabelText('Goals'), { target: { value: '1. New goal' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(savePrivate).toHaveBeenCalledWith(expect.objectContaining({ label: '1-year goals', value: '1. New goal', position: 4 })))
})

// Made-up values.
const VALUES = [
  { id: 'v2', label: 'Financial values', value: '1. Test thrift', position: 5, created_at: '2026-12-20T10:00:00.000Z' },
  { id: 'v1', label: 'Personal values', value: '1. Test calm', position: 6, created_at: '2026-12-20T10:00:00.000Z' },
]

test('values: one switch, off by default and when the app is left; personal, financial, relational', async () => {
  listPrivate.mockResolvedValue([...LINES, ...VALUES])
  render(<Values say={() => {}} />)
  const sw = screen.getByRole('switch', { name: /Values/ })
  await act(async () => {})
  expect(screen.queryByText('1. Test calm')).toBeNull()
  fireEvent.click(sw)
  const rows = await screen.findAllByRole('button', { name: /^Edit/ })
  expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Edit Personal values', 'Edit Financial values', 'Edit Relational values'])
  expect(screen.getByText('1. Test calm')).toBeInTheDocument()
  setHidden(true)
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  setHidden(false)
  expect(sw).toHaveAttribute('aria-checked', 'false')
  expect(screen.queryByText('1. Test calm')).toBeNull()
})

test('values do not show among the private lines, and an empty row saves under its fixed label', async () => {
  listPrivate.mockResolvedValue([...LINES, ...VALUES])
  const { unmount } = render(<PrivateInfo say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Private info/ }))
  expect(await screen.findByText('Home address')).toBeInTheDocument()
  expect(screen.queryByText('1. Test calm')).toBeNull()
  unmount()
  render(<Values say={() => {}} />)
  fireEvent.click(screen.getByRole('switch', { name: /Values/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Relational values' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.input(within(dialog).getByLabelText('Values'), { target: { value: '1. Test trust' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(savePrivate).toHaveBeenCalledWith(expect.objectContaining({ label: 'Relational values', value: '1. Test trust', position: 7 })))
})
