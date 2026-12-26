import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { EMPTY_DAY } from '../../health/checks'

const rows = vi.hoisted(() => ({ v: [] as any[] }))
const m = vi.hoisted(() => ({ listDays: vi.fn(), peekDay: vi.fn(), setCheck: vi.fn(), saveHobby: vi.fn(), patchHobby: vi.fn() }))
vi.mock('../../data/checkins', () => ({ listDays: m.listDays, peekDay: m.peekDay, setCheck: m.setCheck }))
vi.mock('../../data/hobbies', () => ({
  peekHobbies: () => rows.v, listHobbies: async () => rows.v, saveHobby: m.saveHobby, patchHobby: m.patchHobby, HOBBIES_CHANGED: 'hobbies:changed',
}))
import { Hobbies } from './Hobbies'

// Made-up hobbies. Thu 31.12.2026.
const THU = '2026-12-31'
const now = new Date(`${THU}T10:00:00+02:00`)
const hobby = (id: string, title: string, p = {}) => ({ id, title, icon: 'star', added_on: '2026-12-26', removed_on: null, created_at: id, ...p })
const row = (id: string) => document.querySelector(`[data-hobby="${id}"]`) as HTMLElement

beforeEach(() => {
  rows.v = [hobby('h1', 'Knitting'), hobby('h2', 'Pottery')]
  m.listDays.mockReset().mockResolvedValue({})
  m.peekDay.mockReset().mockReturnValue(null)
  m.setCheck.mockReset().mockResolvedValue('saved')
  m.saveHobby.mockReset().mockResolvedValue('saved')
  m.patchHobby.mockReset().mockResolvedValue('saved')
})

test('ticking 1 of 2 = half done, 2 of 2 = done; the tick is saved under the hobby', async () => {
  render(<Hobbies now={now} />)
  const head = await screen.findByTestId('hobby-head')
  expect(head).toHaveTextContent('0 of 2 todayNot done')
  fireEvent.click(screen.getByRole('button', { name: 'Mark Knitting done' }))
  expect(m.setCheck).toHaveBeenCalledWith(THU, 'h1', true)
  await waitFor(() => expect(head).toHaveTextContent('1 of 2 todayHalf done'))
  expect(row('h1')).toHaveClass('is-done') // greyed out and crossed out, as in Life energy
  expect(row('h2')).not.toHaveClass('is-done')
  expect(screen.getByTestId('hist-week').querySelector(`[data-day="${THU}"]`)).toHaveAttribute('data-state', 'half')
  fireEvent.click(screen.getByRole('button', { name: 'Mark Pottery done' }))
  await waitFor(() => expect(head).toHaveTextContent('2 of 2 todayDone'))
})

test('a refused tick is undone and the reason shown', async () => {
  m.setCheck.mockRejectedValue(new Error('refused'))
  render(<Hobbies now={now} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Mark Knitting done' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('refused')
  expect(screen.getByTestId('hobby-head')).toHaveTextContent('0 of 2')
})

test('stats per hobby: this week (Mon on), 30 days, last time', async () => {
  const on = (...ids: string[]) => ({ ...EMPTY_DAY, ...Object.fromEntries(ids.map((i) => [i, true])) })
  m.listDays.mockResolvedValue({ '2026-12-27': on('h1', 'h2'), '2026-12-28': on('h1'), '2026-12-29': on('h1') })
  render(<Hobbies now={now} />)
  await waitFor(() => expect(row('h1')).toHaveTextContent('2 this week · 3 in 30d · last Tue'))
  expect(row('h2')).toHaveTextContent('0 this week · 1 in 30d · last Sun')
})

test('history: all, half, missed; one hobby on its own; days before the first hobby have no data', async () => {
  rows.v = [hobby('h1', 'Knitting', { added_on: '2026-12-29' }), hobby('h2', 'Pottery', { added_on: '2026-12-29' })]
  m.listDays.mockResolvedValue({ '2026-12-29': { ...EMPTY_DAY, h1: true, h2: true }, '2026-12-30': { ...EMPTY_DAY, h2: true } })
  render(<Hobbies now={now} />)
  const cell = (d: string) => screen.getByTestId('hist-week').querySelector(`[data-day="${d}"]`) as HTMLElement
  await waitFor(() => expect(cell('2026-12-29')).toHaveAttribute('data-state', 'done'))
  expect(cell('2026-12-30')).toHaveAttribute('data-state', 'half')
  expect(cell('2026-12-31')).toHaveAttribute('data-state', 'miss')
  expect(cell('2026-12-28')).toHaveAttribute('data-state', 'none')
  fireEvent.click(cell('2026-12-30'))
  expect(screen.getByTestId('hist-day')).toHaveTextContent('Wed 30 Dec 2026 · 1 of 2')
  fireEvent.change(screen.getByLabelText('Filter'), { target: { value: 'h1' } })
  expect(cell('2026-12-30')).toHaveAttribute('data-state', 'miss')
})

test('+ Add with Enter saves a hobby that counts from today; an empty name is refused', async () => {
  rows.v = []
  render(<Hobbies now={now} />)
  expect(await screen.findByText('No hobbies yet')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
  const dialog = screen.getByRole('dialog')
  const form = dialog.querySelector('form')!
  fireEvent.submit(form)
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Name the hobby')
  fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: '  Paper   folding ' } })
  fireEvent.click(within(dialog).getByRole('radio', { name: 'edit' }))
  fireEvent.submit(form)
  await waitFor(() => expect(m.saveHobby).toHaveBeenCalledWith(expect.objectContaining({ title: 'Paper folding', icon: 'edit', added_on: THU, removed_on: null })))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('tap a hobby = edit; Remove asks once, then stops it from today', async () => {
  render(<Hobbies now={now} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Knitting' }))
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Knitting')
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(m.patchHobby).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
  await waitFor(() => expect(m.patchHobby).toHaveBeenCalledWith('h1', { removed_on: THU }))
})
