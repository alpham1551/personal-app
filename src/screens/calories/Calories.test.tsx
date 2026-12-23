import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import type { Meal } from '../../data/meals'

const listMeals = vi.hoisted(() => vi.fn())
const saveMeal = vi.hoisted(() => vi.fn())
const deleteMeal = vi.hoisted(() => vi.fn())
const dayTotals = vi.hoisted(() => vi.fn())
const getBudget = vi.hoisted(() => vi.fn())
const peekMeals = vi.hoisted(() => vi.fn())
const peekBudget = vi.hoisted(() => vi.fn())
const firstMealDay = vi.hoisted(() => vi.fn())
const saveBudget = vi.hoisted(() => vi.fn())
vi.mock('../../data/meals', async (orig) => ({ budgetOn: (await orig<typeof import('../../data/meals')>()).budgetOn, saveBudget, listMeals, saveMeal, deleteMeal, dayTotals, getBudget, peekMeals, peekBudget, firstMealDay, MEAL_KINDS: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Junk'] }))
import { CalorieCard, calorieView } from './CalorieCard'
import { CalorieSheet } from './CalorieSheet'
import { kindForTime } from './format'

// Made-up meals. "Now" = Sat 19.12.2026 14:20 Bucharest.
const DAY = '2026-12-19'
const NOW = new Date('2026-12-19T12:20:00Z')
const meal = (id: string, name: string, kcal: number, hhmm: string): Meal =>
  ({ id, day: DAY, name, kcal, eaten_at: new Date(`${DAY}T${hhmm}:00+02:00`).toISOString() })
const meals = [meal('a', 'Test breakfast', 520, '08:10'), meal('b', 'Test lunch', 1040, '13:05')]

beforeEach(() => {
  listMeals.mockReset().mockResolvedValue(meals)
  saveMeal.mockReset().mockResolvedValue('saved')
  deleteMeal.mockReset().mockResolvedValue('saved')
  dayTotals.mockReset().mockResolvedValue({ '2026-12-17': 2500, [DAY]: 1560 })
  getBudget.mockReset().mockResolvedValue({ base: 2100, changes: [] }) // made-up budget
  saveBudget.mockReset().mockResolvedValue('saved')
  peekMeals.mockReset().mockReturnValue(null)
  peekBudget.mockReset().mockReturnValue(null)
  firstMealDay.mockReset().mockResolvedValue('2026-11-02')
})

test('calorieView', () => {
  const ok = calorieView(1560, 2100)
  expect(ok).toMatchObject({ left: 540, over: 0, state: 'ok' })
  expect(ok.share).toBeCloseTo(0.743, 3)
  expect(calorieView(2500, 2100)).toEqual({ left: 0, over: 400, share: 1, state: 'over' })
})

test('card shows left, budget and eaten', async () => {
  render(<CalorieCard day={DAY} onOpen={() => {}} />)
  const card = await screen.findByTestId('calorie-card')
  await waitFor(() => expect(card).toHaveTextContent('540'))
  expect(card).toHaveTextContent('of 2,100 kcal')
  expect(card).toHaveTextContent('1,560 eaten')
  expect(card).toHaveAttribute('data-state', 'ok')
})

test('over budget: red card, ring capped, "over by" text', async () => {
  listMeals.mockResolvedValue([meal('a', 'Test feast', 2500, '12:00')])
  render(<CalorieCard day={DAY} onOpen={() => {}} />)
  const card = await screen.findByTestId('calorie-card')
  await waitFor(() => expect(card).toHaveAttribute('data-state', 'over'))
  expect(card).toHaveTextContent('Over by 400 kcal')
  expect(card).not.toHaveTextContent('-')
  expect((card.querySelector('.cal-card__fill') as HTMLElement).style.width).toBe('100%')
})

test('card opens the sheet', async () => {
  const onOpen = vi.fn()
  render(<CalorieCard day={DAY} onOpen={onOpen} />)
  fireEvent.click(await screen.findByTestId('calorie-card'))
  expect(onOpen).toHaveBeenCalled()
})

test('the card has no + icon; a tap on the card opens the meal form (F1, 20.12)', async () => {
  render(<CalorieCard day={DAY} onOpen={() => {}} />)
  const card = await screen.findByTestId('calorie-card')
  expect(card.querySelector('.cal-card__plus, path[d="M12 5v14M5 12h14"]')).toBeNull()
})

async function openSheet() {
  render(<CalorieSheet day={DAY} open onClose={() => {}} now={NOW} />)
  await screen.findByText('Test lunch')
}
const kcalInput = () => screen.getByLabelText('Kcal') as HTMLInputElement
const typeSelect = () => screen.getByLabelText('Meal type') as HTMLSelectElement
const pick = (v: string) => fireEvent.change(typeSelect(), { target: { value: v } })

test('kcal input rejects text, negative and over 10000', async () => {
  await openSheet()
  pick('Snack')
  for (const bad of ['abc', '-5', '10001', '', '12,5']) {
    fireEvent.input(kcalInput(), { target: { value: bad } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  }
  expect(saveMeal).not.toHaveBeenCalled()
  fireEvent.input(kcalInput(), { target: { value: '0' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(saveMeal).toHaveBeenCalledTimes(1))
  expect(saveMeal.mock.calls[0][0].kcal).toBe(0)
})

test('add a meal: type from the dropdown (also written as the name), kcal, time and a client id', async () => {
  await openSheet()
  expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('14:20')
  pick('Lunch')
  fireEvent.input(kcalInput(), { target: { value: '95' } })
  fireEvent.input(screen.getByLabelText('Time'), { target: { value: '10:40' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(saveMeal).toHaveBeenCalled())
  const m = saveMeal.mock.calls[0][0]
  expect(m).toMatchObject({ day: DAY, kind: 'Lunch', name: 'Lunch', kcal: 95, eaten_at: '2026-12-19T08:40:00.000Z' })
  expect(m.id).toMatch(/^[0-9a-f-]{36}$/)
})

test('tap a meal edits it; delete removes it', async () => {
  await openSheet()
  fireEvent.click(screen.getByRole('button', { name: /Test lunch/ }))
  expect(typeSelect().value).toBe('') // an old meal: typed name, no type
  expect(typeSelect()).toHaveTextContent('Test lunch')
  expect(kcalInput().value).toBe('1040')
  fireEvent.input(kcalInput(), { target: { value: '900' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveMeal).toHaveBeenCalledWith(expect.objectContaining({ id: 'b', kcal: 900, name: 'Test lunch', kind: null })))
  fireEvent.click(screen.getByRole('button', { name: /Test breakfast/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(deleteMeal).toHaveBeenCalledWith('a'))
})

test('offline save says "Saved offline · will sync"', async () => {
  saveMeal.mockResolvedValue('queued')
  await openSheet()
  pick('Snack')
  fireEvent.input(kcalInput(), { target: { value: '80' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('Saved offline · will sync')).toBeInTheDocument()
})

test('server error shown verbatim', async () => {
  saveMeal.mockRejectedValue(new Error('new row for relation "meal" violates check constraint "meal_kcal_check"'))
  await openSheet()
  pick('Snack')
  fireEvent.input(kcalInput(), { target: { value: '80' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('new row for relation "meal" violates check constraint "meal_kcal_check"')
})

test('21.12 history opens on Week (Mon–Sun): blue under, yellow over, grey no meals', async () => {
  await openSheet()
  expect(screen.getByTestId('cal-hist-title')).toHaveTextContent('14–20 Dec 2026')
  const bars = await screen.findByTestId('cal-history')
  await waitFor(() => expect(within(bars).getAllByTestId('cal-bar')[3]).toHaveAttribute('data-state', 'warn')) // Thu 17: 2,500
  const all = within(bars).getAllByTestId('cal-bar')
  expect(all).toHaveLength(7)
  expect(all[5]).toHaveAttribute('data-state', 'good') // Sat 19 (today): 1,560
  expect(all[0]).toHaveAttribute('data-state', 'none') // Mon 14: nothing
  expect(all[6]).toHaveAttribute('data-state', 'none') // Sun 20: future
  expect(all[6].closest('button')).toBeDisabled()
})

test('21.12 history: Month has one bar per day, Year one square per day', async () => {
  await openSheet()
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  expect(screen.getByTestId('cal-hist-title')).toHaveTextContent('December 2026')
  await waitFor(() => expect(dayTotals).toHaveBeenLastCalledWith('2026-12-01', '2026-12-31'))
  expect(within(screen.getByTestId('cal-history')).getAllByTestId('cal-bar')).toHaveLength(31)
  fireEvent.click(screen.getByRole('button', { name: 'Year' }))
  await waitFor(() => expect(dayTotals).toHaveBeenLastCalledWith('2026-01-01', '2026-12-31'))
  const year = screen.getByTestId('cal-year')
  expect(year.querySelectorAll('[data-day]')).toHaveLength(365)
  await waitFor(() => expect(year.querySelector('[data-day="2026-12-17"]')).toHaveAttribute('data-state', 'warn'))
})

test('21.12 history: ◀ stops at the first month with a meal', async () => {
  await openSheet()
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Previous' })).not.toBeDisabled())
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  expect(screen.getByTestId('cal-hist-title')).toHaveTextContent('November 2026')
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Next' })).not.toBeDisabled()
})

test('21.12: the pop-up opens with the cursor in Kcal; a number + Enter adds the meal', async () => {
  await openSheet()
  await waitFor(() => expect(document.activeElement).toBe(kcalInput()))
  fireEvent.input(kcalInput(), { target: { value: '450' } })
  fireEvent.submit(kcalInput().form!)
  await waitFor(() => expect(saveMeal).toHaveBeenCalledWith(expect.objectContaining({ day: DAY, kind: 'Lunch', kcal: 450 })))
  expect(kcalInput().value).toBe('')
})

test('21.12: a tapped day inside 7 days shows its meals, editable, with + Add for that day', async () => {
  const thu = { ...meal('t', 'Dinner', 2500, '19:00'), day: '2026-12-17', kind: 'Dinner' as const }
  listMeals.mockImplementation((d: string) => Promise.resolve(d === '2026-12-17' ? [thu] : meals))
  await openSheet()
  fireEvent.click(await screen.findByRole('button', { name: /^Thu 17 Dec 2026/ }))
  const panel = await screen.findByTestId('cal-day')
  expect(await within(panel).findByText('2,500 of 2,100 kcal')).toBeInTheDocument()
  fireEvent.click(within(panel).getByRole('button', { name: '+ Add a meal on Thu 17 Dec' }))
  expect(screen.getByTestId('meal-form-day')).toHaveTextContent('Adding to Thu 17 Dec')
  fireEvent.input(kcalInput(), { target: { value: '200' } })
  fireEvent.submit(kcalInput().form!)
  await waitFor(() => expect(saveMeal).toHaveBeenCalledWith(expect.objectContaining({ day: '2026-12-17', kcal: 200 })))
})

test('21.12: one meal list under the history: today by default, a tapped day replaces it, a second tap goes back', async () => {
  const thu = { ...meal('t', 'Test dinner', 2500, '19:00'), day: '2026-12-17' }
  listMeals.mockImplementation((d: string) => Promise.resolve(d === '2026-12-17' ? [thu] : meals))
  await openSheet()
  const panel = screen.getByTestId('cal-day')
  expect(within(panel).getByText('Today')).toBeInTheDocument()
  expect(within(panel).getByText('Test breakfast')).toBeInTheDocument()
  expect(await within(panel).findByText('1,560 of 2,100 kcal')).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: /Add a meal/ })).toBeNull() // the form above is already for today
  expect(screen.getAllByText('Test lunch')).toHaveLength(1)
  expect(screen.getByRole('button', { name: /^Sat 19 Dec 2026/ })).toHaveAttribute('aria-pressed', 'true')

  fireEvent.click(await screen.findByRole('button', { name: /^Thu 17 Dec 2026/ }))
  expect(await screen.findByText('Test dinner')).toBeInTheDocument()
  expect(screen.queryByText('Test lunch')).toBeNull()
  expect(screen.getByTestId('cal-day')).toHaveTextContent('Thu 17 Dec 2026')

  fireEvent.click(screen.getByRole('button', { name: /^Thu 17 Dec 2026/ }))
  expect(await screen.findByText('Test lunch')).toBeInTheDocument()
  expect(screen.queryByText('Test dinner')).toBeNull()
})

test('21.12: a square in Year shows that day too; days after today do nothing', async () => {
  const thu = { ...meal('t', 'Test dinner', 2500, '19:00'), day: '2026-12-17' }
  listMeals.mockImplementation((d: string) => Promise.resolve(d === '2026-12-17' ? [thu] : meals))
  await openSheet()
  fireEvent.click(screen.getByRole('button', { name: 'Year' }))
  const cell = (d: string) => screen.getByTestId('cal-year').querySelector(`[data-day="${d}"]`)!
  await waitFor(() => { fireEvent.click(cell('2026-12-25')); expect(screen.getByTestId('cal-day')).toHaveTextContent('Today') })
  fireEvent.click(cell('2026-12-17'))
  expect(await screen.findByText('Test dinner')).toBeInTheDocument()
  expect(cell('2026-12-17')).toHaveClass('is-sel')
})

test('21.12: a day older than 7 days is read-only', async () => {
  const old = { ...meal('o', 'Lunch', 900, '13:00'), day: '2026-12-11', kind: 'Lunch' as const }
  listMeals.mockImplementation((d: string) => Promise.resolve(d === '2026-12-11' ? [old] : meals))
  await openSheet()
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Fri 11 Dec 2026/ }))
  const panel = await screen.findByTestId('cal-day')
  expect(await within(panel).findByText('Lunch')).toBeInTheDocument()
  expect(within(panel).getByText('Locked · older than 7 days')).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: /Lunch/ })).toBeNull()
  expect(within(panel).queryByRole('button', { name: /Add a meal/ })).toBeNull()
})

test('21.12: opened on a day older than 7 days, the form is replaced by a lock note', async () => {
  render(<CalorieSheet day="2026-12-10" open onClose={() => {}} now={NOW} />)
  expect(await screen.findByTestId('cal-locked')).toBeInTheDocument()
  expect(screen.queryByLabelText('Kcal')).toBeNull()
})

test('Esc closes the sheet', async () => {
  const onClose = vi.fn()
  render(<CalorieSheet day={DAY} open onClose={onClose} now={NOW} />)
  await screen.findByText('Test lunch')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalled()
})

test('a past day from search is labelled with its date', async () => {
  render(<CalorieSheet day="2026-12-18" open onClose={() => {}} now={NOW} />)
  expect(await screen.findByText('Fri 18 Dec 2026')).toBeInTheDocument()
})

test('saving an edit keeps the "Saved" message', async () => {
  await openSheet()
  fireEvent.click(screen.getByRole('button', { name: /Test lunch/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved')).toBeInTheDocument()
})

// --- saved copy first ---

const never = () => new Promise<never>(() => {})

test('the sheet shows the meals and budget on this device before the server answers', () => {
  peekMeals.mockReturnValue(meals)
  peekBudget.mockReturnValue({ base: 1900, changes: [] })
  for (const f of [listMeals, dayTotals, getBudget]) f.mockImplementation(never)
  render(<CalorieSheet day={DAY} open onClose={() => {}} now={NOW} />)
  expect(screen.getByText('Test breakfast')).toBeInTheDocument()
  expect(screen.queryByText('Loading…')).toBeNull()
  expect(screen.getByText('1,560 of 1,900 kcal')).toBeInTheDocument()
})

test('the sheet: a failed refresh keeps the list and shows the error word for word', async () => {
  peekMeals.mockReturnValue(meals)
  listMeals.mockRejectedValue(new Error('boom'))
  render(<CalorieSheet day={DAY} open onClose={() => {}} now={NOW} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(screen.getByText('Test breakfast')).toBeInTheDocument()
})

test('the sheet asks for nothing while it is closed', () => {
  render(<CalorieSheet day={DAY} open={false} onClose={() => {}} now={NOW} />)
  for (const f of [listMeals, dayTotals, getBudget]) expect(f).not.toHaveBeenCalled()
})

test('kindForTime: Breakfast before 12, Lunch 12–16:59, Dinner from 17', () => {
  expect(kindForTime('00:00')).toBe('Breakfast')
  expect(kindForTime('11:59')).toBe('Breakfast')
  expect(kindForTime('12:00')).toBe('Lunch')
  expect(kindForTime('16:59')).toBe('Lunch')
  expect(kindForTime('17:00')).toBe('Dinner')
  expect(kindForTime('23:59')).toBe('Dinner')
  expect(kindForTime('9:00')).toBeNull()
})

test('21.12: the type is pre-picked from the time (14:20 → Lunch); nothing is saved until Add', async () => {
  await openSheet()
  expect(typeSelect().value).toBe('Lunch')
  expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('14:20')
  expect([...typeSelect().options].slice(1).map((o) => o.value)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Junk'])
  expect(screen.queryByLabelText('Meal')).toBeNull()
  expect(saveMeal).not.toHaveBeenCalled()
  fireEvent.input(kcalInput(), { target: { value: '300' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(saveMeal).toHaveBeenCalledWith(expect.objectContaining({ kind: 'Lunch', kcal: 300 })))
})

test('21.12: the type follows a changed time until it is picked by hand', async () => {
  await openSheet()
  const timeInput = screen.getByLabelText('Time') as HTMLInputElement
  fireEvent.input(timeInput, { target: { value: '19:30' } })
  expect(typeSelect().value).toBe('Dinner')
  pick('Snack')
  fireEvent.input(timeInput, { target: { value: '08:00' } })
  expect(typeSelect().value).toBe('Snack')
  fireEvent.input(kcalInput(), { target: { value: '150' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(saveMeal).toHaveBeenCalledWith(expect.objectContaining({ kind: 'Snack', kcal: 150 })))
})

test('F6: the meal list shows the type for typed meals', async () => {
  listMeals.mockResolvedValue([{ ...meal('c', 'Dinner', 700, '19:00'), kind: 'Dinner' }])
  peekMeals.mockReturnValue(null)
  render(<CalorieSheet day={DAY} open onClose={() => {}} now={NOW} />)
  expect(await screen.findByRole('button', { name: /Dinner/ })).toBeInTheDocument()
})

const swipeOpen = (el: HTMLElement) => {
  const sw = el.closest('[data-testid="swipe-row"]') as HTMLElement
  fireEvent.pointerDown(sw, { button: 0, clientX: 300, clientY: 10, pointerId: 1 })
  fireEvent.pointerMove(sw, { clientX: 200, clientY: 12, pointerId: 1 })
  fireEvent.pointerUp(sw, { clientX: 200, clientY: 12, pointerId: 1 })
}

test('F7 swipe a meal: Trash deletes it, Undo saves it back', async () => {
  await openSheet()
  swipeOpen(screen.getByText('Test lunch'))
  fireEvent.click(screen.getByRole('button', { name: /^Trash Test lunch/ }))
  await waitFor(() => expect(deleteMeal).toHaveBeenCalledWith('b'))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveMeal).toHaveBeenCalledWith(expect.objectContaining({ id: 'b', kcal: 1040 })))
})

// --- 23.12: the target can change, from today on ---

const targetButton = () => screen.findByRole('button', { name: /change the daily target/ })
const targetInput = () => screen.getByLabelText('Daily target, from today on') as HTMLInputElement

test('the target is changed from the pop-up: today moves, earlier days keep theirs', async () => {
  await openSheet()
  fireEvent.click(await targetButton())
  expect(targetInput().value).toBe('2100')
  fireEvent.input(targetInput(), { target: { value: '1500' } })
  getBudget.mockResolvedValue({ base: 2100, changes: [{ from_day: DAY, kcal: 1500 }] })
  fireEvent.submit(targetInput().form!)
  await waitFor(() => expect(saveBudget).toHaveBeenCalledWith(1500, NOW))
  expect(await screen.findByText('1,560 of 1,500 kcal')).toBeInTheDocument()
  expect(screen.getByText('Target saved, from today on')).toBeInTheDocument()
  expect(screen.getByText('Under target')).toBeInTheDocument()
  expect(screen.getAllByTestId('cal-step').map((e) => e.style.bottom)).toEqual(['104px', '104px', '104px', '104px', '104px', '74px', '74px'])
  fireEvent.click(screen.getByRole('button', { name: /^Thu 17 Dec 2026/ }))
  expect(await screen.findByText(/ of 2,100 kcal$/)).toBeInTheDocument()
})

test('a past day has no way to change the target', async () => {
  await openSheet()
  await targetButton()
  fireEvent.click(screen.getByRole('button', { name: /^Thu 17 Dec 2026/ }))
  await waitFor(() => expect(screen.queryByRole('button', { name: /change the daily target/ })).toBeNull())
})

test('a wrong target is refused and nothing is saved', async () => {
  await openSheet()
  fireEvent.click(await targetButton())
  for (const bad of ['', 'abc', '-5', '499', '10001', '1800.5']) {
    fireEvent.input(targetInput(), { target: { value: bad } })
    fireEvent.submit(targetInput().form!)
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Target:/)
  }
  expect(saveBudget).not.toHaveBeenCalled()
})

test('saving or cancelling the target puts the focus back on its line', async () => {
  await openSheet()
  fireEvent.click(await targetButton())
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  const line = await targetButton()
  await waitFor(() => expect(document.activeElement).toBe(line))
  expect(saveBudget).not.toHaveBeenCalled()
})

test('a target refused after another day was picked still shows its error, and no note on that day', async () => {
  let refuse!: (e: Error) => void
  saveBudget.mockReturnValue(new Promise((_, no) => { refuse = no }))
  await openSheet()
  fireEvent.click(await targetButton())
  fireEvent.input(targetInput(), { target: { value: '1500' } })
  fireEvent.submit(targetInput().form!)
  fireEvent.click(screen.getByRole('button', { name: /^Thu 17 Dec 2026/ }))
  refuse(new Error('JWT expired'))
  expect(await screen.findByRole('alert')).toHaveTextContent(/^JWT expired$/)
  expect(screen.queryByText(/Target saved/)).toBeNull()
})
