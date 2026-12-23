import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/preact'
import { DEFAULT_ITEMS } from '../../health/checks'
import { addDaysIso } from '../../health/workouts'

const dayTotals = vi.hoisted(() => vi.fn())
const listDays = vi.hoisted(() => vi.fn())
const listWorkoutsBetween = vi.hoisted(() => vi.fn())
vi.mock('../../data/meals', () => ({ dayTotals, getBudget: async () => ({ base: 2000, changes: [] }), budgetOn: (b: { base: number }) => b.base }))
vi.mock('../../data/checkins', () => ({ listDays }))
vi.mock('../../data/workouts', () => ({ listWorkoutsBetween, WORKOUTS_CHANGED: 'workouts:changed' }))
import { Patterns } from './Patterns'

// Made-up days.
const TODAY = '2029-03-26'
const back = (n: number) => addDaysIso(TODAY, -n)
beforeEach(() => { listDays.mockReset().mockResolvedValue({}); listWorkoutsBetween.mockReset().mockResolvedValue([]) })

test('too early: how many full days there are, no findings', async () => {
  dayTotals.mockResolvedValue({ [back(1)]: 1900, [back(2)]: 1800, [TODAY]: 1900 })
  render(<Patterns today={TODAY} items={DEFAULT_ITEMS} />)
  expect(await screen.findByTestId('patterns-wait')).toHaveTextContent('2 of 28')
  expect(dayTotals).toHaveBeenCalledWith(back(84), back(1))
  expect(screen.queryByTestId('pattern')).toBeNull()
})

test('a habit that goes with eating less is a blue card with both averages', async () => {
  const days = Array.from({ length: 40 }, (_, i) => back(i + 1))
  dayTotals.mockResolvedValue(Object.fromEntries(days.map((d, i) => [d, (i % 2 ? 1800 : 2100) + (i % 5) * 10])))
  listWorkoutsBetween.mockResolvedValue(days.filter((_, i) => i % 2).map((day) => ({ day, finished: true })))
  render(<Patterns today={TODAY} items={DEFAULT_ITEMS} />)
  const card = await screen.findByTestId('pattern')
  expect(card).toHaveClass('pat--good')
  expect(card).toHaveTextContent('Workout300 kcal less')
  expect(card).toHaveTextContent('From 40 days')
  expect(screen.getByText(/does not prove a cause/)).toBeInTheDocument()
})

test('a failed load is reported', async () => {
  dayTotals.mockRejectedValue(new Error('No luck'))
  render(<Patterns today={TODAY} items={DEFAULT_ITEMS} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('No luck')
})
