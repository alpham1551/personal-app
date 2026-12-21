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
vi.mock('../../data/myPrivate', () => ({ PRIVATE_CHANGED: 'private:changed', peekPrivate: () => null, listPrivate, savePrivate, deletePrivate }))
// Settings come from the device copy only (no server in tests).
vi.mock('../../data/settings', async (original) => {
  const real = await original<typeof import('../../data/settings')>()
  return { ...real, loadSettings: () => Promise.resolve(real.peekSettings()) }
})
import { GENERIC_SUGGESTED, PrivateInfo } from './PrivateInfo'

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
