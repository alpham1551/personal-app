import { fireEvent, render, screen, within } from '@testing-library/preact'
import { HistoryGrid } from './HistoryGrid'

const filters = [{ value: 'overall', label: 'Life energy' }, { value: 'x', label: 'X' }]
const show = (extra = {}) => {
  const onRange = vi.fn()
  const cell = vi.fn((d: string, f: string) => (f === 'overall' ? (d.endsWith('9') ? 'warn' : 'good') : d.endsWith('9') ? 'miss' : 'done') as any)
  render(<HistoryGrid today="2026-12-20" first="2026-12-19" filters={filters} cell={cell} share={(d) => (d.endsWith('9') ? 0.6 : 1)} detail={(d, f) => <span>detail {d} {f}</span>} onRange={onRange} {...extra} />)
  return { onRange, cell }
}
const cols = (view: 'week' | 'month') => within(screen.getByTestId(`hist-${view}`)).getAllByRole('button')
const bar = (el: HTMLElement) => within(el).getByTestId('hist-bar')

test('26.12: Week, Month, Year in that order; opens on Week (Mon–Sun), the first filter; loads that week', () => {
  const { onRange } = show()
  expect(within(screen.getByRole('group', { name: 'View' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Week', 'Month', 'Year'])
  expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('hist-title')).toHaveTextContent('14–20 Dec 2026')
  expect((screen.getByLabelText('Filter') as HTMLSelectElement).value).toBe('overall')
  expect(onRange).toHaveBeenCalledWith('2026-12-14', '2026-12-20')
  expect(cols('week')).toHaveLength(7)
})

test('overall: the bar is the share done, 80% is the target line; a filter: a full bar when done, a stub when not', () => {
  show()
  const [sat, sun] = cols('week').slice(5)
  expect(sat).toHaveTextContent('60%')
  expect(bar(sat).style.height).toBe('78px') // 60 of 80, line at 104 px
  expect(bar(sun).style.height).toBe('126px') // stops at the top
  expect(screen.getByText('Target')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Filter'), { target: { value: 'x' } })
  expect(cols('week')[6]).toHaveTextContent('✓')
  expect(bar(cols('week')[6]).style.height).toBe('104px')
  expect(bar(cols('week')[5]).style.height).toBe('4px')
  expect(screen.queryByText('Target')).toBeNull()
  expect(screen.getByText('Not done')).toBeInTheDocument()
})

test('month: a bar per day; before the first day and after today = no data and not tappable', () => {
  const { cell } = show()
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  const days = cols('month')
  expect(days).toHaveLength(31)
  expect(days[17]).toHaveAttribute('data-state', 'none') // 18 Dec, before 19.12
  expect(days[17]).toBeDisabled()
  expect(days[18]).toHaveAttribute('data-state', 'warn')
  expect(days[20]).toBeDisabled() // future
  expect(cell).not.toHaveBeenCalledWith('2026-12-21', 'overall')
})

test('◀ ▶ move one period and load it; off at both ends', () => {
  const { onRange } = show({ first: '2026-12-08' })
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('7–13 Dec 2026')
  expect(onRange).toHaveBeenLastCalledWith('2026-12-07', '2026-12-13')
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByTestId('hist-title')).toHaveTextContent('14–20 Dec 2026')
})

test('today is listed by default; a tapped day replaces it, a second tap goes back; also in Year', () => {
  const { onRange } = show()
  const day = () => screen.getByTestId('hist-day')
  expect(day()).toHaveTextContent('detail 2026-12-20 overall')
  fireEvent.click(screen.getByRole('button', { name: /19 Dec/ }))
  expect(day()).toHaveTextContent('detail 2026-12-19 overall')
  fireEvent.click(screen.getByRole('button', { name: /19 Dec/ }))
  expect(day()).toHaveTextContent('detail 2026-12-20 overall')
  fireEvent.click(screen.getByRole('button', { name: 'Year' }))
  expect(onRange).toHaveBeenLastCalledWith('2026-01-01', '2026-12-31')
  const grid = screen.getByTestId('hist-year')
  expect(grid.querySelectorAll('i[data-day]')).toHaveLength(365)
  fireEvent.click(grid.querySelector('[data-day="2026-12-19"]')!)
  expect(day()).toHaveTextContent('detail 2026-12-19 overall')
  fireEvent.click(grid.querySelector('[data-day="2026-12-18"]')!) // before the first day: nothing
  expect(day()).toHaveTextContent('detail 2026-12-19 overall')
})
