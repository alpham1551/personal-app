import { vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/preact'

vi.mock('./Measurements', () => ({ Measurements: (p: any) => <div data-testid="measurements-view" data-log={String(!!p.log)} data-month={p.month ?? ''} /> }))
vi.mock('./LifeEnergy', () => ({ LifeEnergy: () => <div data-testid="life-energy" /> }))
vi.mock('./useHealthRings', () => ({ useHealthRings: () => [
  { id: 'energy', label: 'Life energy', icon: 'energy', share: 0.5, sub: '50% done' }, { id: 'workouts', label: 'Workouts', icon: 'dumbbell', share: 0, sub: '0 of 3' },
  { id: 'hobbies', label: 'Hobbies', icon: 'sparkle', share: 0.5, sub: '1 of 2' }, { id: 'measurements', label: 'Measurements', icon: 'ruler', share: 0, sub: '0 of 7' },
] }))
vi.mock('./Hobbies', () => ({ Hobbies: () => <div data-testid="hobbies-view" /> }))
vi.mock('./Workouts', () => ({ Workouts: () => <div data-testid="workouts-view" /> }))
vi.mock('./SessionLog', () => ({ SessionLog: (p: any) => <div data-testid="session-log" data-id={p.id} /> }))
vi.mock('./RoutineEditor', () => ({ RoutineEditor: (p: any) => <div data-testid="routine-editor" data-id={p.id} /> }))
vi.mock('../calories/CalorieCard', () => ({ CalorieCard: () => <button type="button" data-testid="calorie-card">cal</button> }))
vi.mock('../calories/CalorieSheet', () => ({ CalorieSheet: (p: any) => (p.open ? <div data-testid="cal-sheet" data-day={p.day} /> : null) }))
import { Health } from './Health'

test('four circles in order, Hobbies between Workouts and Measurements', () => {
  render(<Health />)
  const tabs = screen.getAllByRole('tab').map((t) => t.querySelector('.ring__label')!.textContent)
  expect(tabs).toEqual(['Life energy', 'Workouts', 'Hobbies', 'Measurements'])
  expect(screen.getByRole('tablist')).toBeInTheDocument()
})

test('life energy tab open by default', () => {
  render(<Health />)
  expect(screen.getByRole('tab', { name: /^Life energy/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: /^Measurements/ })).toHaveAttribute('aria-selected', 'false')
  expect(screen.getByTestId('life-energy')).toBeInTheDocument()
})

test('tapping Measurements shows the measurements view', () => {
  render(<Health />)
  expect(screen.queryByTestId('measurements-view')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /^Measurements/ }))
  expect(screen.getByTestId('measurements-view')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: /^Measurements/ })).toHaveAttribute('aria-selected', 'true')
})

test('workouts tab shows the workouts view', () => {
  render(<Health />)
  fireEvent.click(screen.getByRole('tab', { name: /^Workouts/ }))
  expect(screen.getByTestId('workouts-view')).toBeInTheDocument()
})

test('the hobbies link opens the Hobbies tab', () => {
  render(<Health tab="hobbies" />)
  expect(screen.getByTestId('hobbies-view')).toBeInTheDocument()
})

test('a workout or a routine link takes the whole screen', () => {
  const { unmount } = render(<Health tab="workouts" params={{ session: 'w1' }} />)
  expect(screen.getByTestId('session-log')).toHaveAttribute('data-id', 'w1')
  expect(screen.queryByRole('tablist')).toBeNull()
  unmount()
  render(<Health tab="workouts" params={{ routine: 'new' }} />)
  expect(screen.getByTestId('routine-editor')).toHaveAttribute('data-id', 'new')
})

test('calorie card is docked after the content on every Health tab (22.12)', () => {
  render(<Health />)
  for (const name of ['Life energy', 'Workouts', 'Hobbies', 'Measurements']) {
    fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }))
    const card = screen.getByTestId('calorie-card')
    expect(card.closest('.cal-dock')).not.toBeNull()
    expect(screen.getByRole('tabpanel').compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
})

test('initial tab comes from the route', () => {
  render(<Health tab="measurements" params={{ month: '2025-12', log: '1' }} />)
  expect(screen.getByRole('tab', { name: /^Measurements/ })).toHaveAttribute('aria-selected', 'true')
  const v = screen.getByTestId('measurements-view')
  expect(v).toHaveAttribute('data-month', '2025-12')
  expect(v).toHaveAttribute('data-log', 'true')
})

test('calories route = Life energy with the sheet open', () => {
  render(<Health tab="calories" params={{ day: '2026-12-18' }} />)
  expect(screen.getByRole('tab', { name: /^Life energy/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByTestId('cal-sheet')).toHaveAttribute('data-day', '2026-12-18')
})

test('26.12 a link to the tab first opened still works after tapping another tab', async () => {
  location.hash = '#/health/hobbies'
  render(<Health tab="hobbies" />)
  fireEvent.click(screen.getByRole('tab', { name: /^Life energy/ }))
  expect(location.hash).toBe('#/health/energy')
  location.hash = '#/health/hobbies'
  expect(await screen.findByTestId('hobbies-view')).toBeInTheDocument()
})
