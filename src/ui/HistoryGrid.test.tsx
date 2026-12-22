import { fireEvent, render, screen, within } from '@testing-library/preact'
import { HistoryGrid } from './HistoryGrid'

const filters = [{ value: 'overall', label: 'Life energy' }, { value: 'x', label: 'X' }]
const show = (extra = {}) => {
  const onRange = vi.fn()
  const cell = vi.fn((d: string, f: string) => (f === 'overall' ? (d.endsWith('7') ? 'warn' : 'good') : 'done') as any)
  render(<HistoryGrid today="2026-12-20" first="2026-12-19" filters={filters} cell={cell} detail={(d, f) => <span>detail {d} {f}</span>} onRange={onRange} {...extra} />)
  return { onRange, cell }
}

test('opens on Month, current month, the first filter; loads that whole month', () => {
  const { onRange } = show()
  expect(screen.getByTestId('hist-title')).toHaveTextContent('December 2026')
  expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
  expect((screen.getByLabelText('Filter') as HTMLSelectElement).value).toBe('overall')
  expect(onRange).toHaveBeenCalledWith('2026-12-01', '2026-12-31')
})

test('month: 31 day squares; before the first day and after today = no data; today live', () => {
  const { cell } = show()
  const days = within(screen.getByTestId('hist-month')).getAllByRole('button')
  expect(days).toHaveLength(31)
  expect(days[17]).toHaveAttribute('data-state', 'none') // 18 Dec, before 19.12
  expect(days[18]).toHaveAttribute('data-state', 'good')
  expect(days[19]).toHaveClass('is-tday')
  expect(days[20]).toHaveAttribute('data-state', 'none') // future
  expect(cell).not.toHaveBeenCalledWith('2026-12-21', 'overall')
})

test('▶ disabled on the current period; ◀ disabled on the period holding the first day', () => {
  show()
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
})

test('◀ ▶ move one period and load it', () => {
  const { onRange } = show({ first: '2025-01-01' })
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('November 2026')
  expect(onRange).toHaveBeenLastCalledWith('2026-11-01', '2026-11-30')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('December 2026')
})

test('year: all 365 days at once, no sideways scroll needed (grid columns are fractions)', () => {
  const { onRange } = show()
  fireEvent.click(screen.getByRole('button', { name: 'Year' }))
  expect(onRange).toHaveBeenLastCalledWith('2026-01-01', '2026-12-31')
  const grid = screen.getByTestId('hist-year')
  expect(grid.querySelectorAll('i[data-day]')).toHaveLength(365)
  expect((grid.querySelector('.ya__grid') as HTMLElement).style.gridTemplateColumns).toMatch(/repeat\(5[34], minmax\(0(px)?, 1fr\)\)/)
})

test('week: 7 large squares with weekday letters', () => {
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Week' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('14–20 Dec')
  expect(within(screen.getByTestId('hist-week')).getAllByRole('button')).toHaveLength(7)
})

test('tap a day shows what it held; the filter changes the colours and the legend', () => {
  show()
  fireEvent.click(screen.getByRole('button', { name: /19 Dec/ }))
  expect(screen.getByTestId('hist-day')).toHaveTextContent('detail 2026-12-19 overall')
  expect(screen.getByText('Over 50%')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Filter'), { target: { value: 'x' } })
  expect(screen.getByText('Not done')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /19 Dec/ })).toHaveAttribute('data-state', 'done')
})

test('21.12 recent: opens on the last 7 days; ◀ ▶ move 7 days; back from Month it is the last 7 days again', () => {
  const { onRange } = show({ first: '2025-01-01', today: '2026-12-22', recent: true })
  expect(screen.getByTestId('hist-title')).toHaveTextContent('16–22 Dec 2026')
  expect(onRange).toHaveBeenCalledWith('2026-12-16', '2026-12-22')
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('9–15 Dec 2026')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('16–22 Dec 2026')
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  fireEvent.click(screen.getByRole('button', { name: 'Week' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('16–22 Dec 2026')
})
