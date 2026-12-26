import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import type { Week } from '../../data/measurements'

const listWeeks = vi.hoisted(() => vi.fn())
const saveWeek = vi.hoisted(() => vi.fn())
const peekWeeks = vi.hoisted(() => vi.fn())
vi.mock('../../data/measurements', () => ({ listWeeks, saveWeek, peekWeeks }))
// Settings come from the device copy only (no server in tests).
vi.mock('../../data/settings', async (orig) => {
  const real = await orig<typeof import('../../data/settings')>()
  return { ...real, loadSettings: async () => real.peekSettings() }
})
import { Measurements } from './Measurements'
import { weekStartOf } from '../../health/measure'

// Made-up values only. Week 0 starts 28.12.1999; "now" = Sat 13.01.2001 → current week 54 (row 08.01.2001).
const NOW = new Date('2001-01-13T12:00:00Z')

function wk(week: number, week_start: string, v: Partial<Week>): Week {
  return {
    week, week_start, weight_kg: null, neck_cm: null, chest_cm: null, bicep_cm: null, waist_cm: null,
    hip_cm: null, thigh_cm: null, body_fat: null, updated_at: '2000-01-01T00:00:00Z', ...v,
  }
}
const full = (w: number, ws: string, o: Partial<Week> = {}) =>
  wk(w, ws, { weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: 100, hip_cm: 105, thigh_cm: 60, body_fat: 24.65, ...o })

const base: Week[] = [
  wk(53, '2001-01-01', { weight_kg: 99, waist_cm: 111 }),
  full(52, '2000-12-25', { waist_cm: 111, chest_cm: 109, bicep_cm: 36, body_fat: 26.1 }),
  full(51, '2000-12-18', { waist_cm: 112, chest_cm: 110, bicep_cm: 35, body_fat: 26.5 }),
  full(0, '1999-12-28', { waist_cm: 130, body_fat: 40 }),
]

async function show(weeks: Week[] = base) {
  listWeeks.mockResolvedValue(weeks)
  render(<Measurements now={NOW} />)
  await screen.findByTestId('timeline')
}
const row = (n: number) => document.querySelector(`.tl [data-week="${n}"]`) as HTMLElement

// Made-up settings.
const SETTINGS = { height_cm: 170, waist_goal_cm: 100, waist_goal_low_cm: 95, measure_start: '1999-12-28' }
const setSettings = (v: object) => localStorage.setItem('cache:settings', JSON.stringify(v))

beforeEach(() => {
  setSettings(SETTINGS)
  listWeeks.mockReset()
  peekWeeks.mockReset().mockReturnValue(null)
  saveWeek.mockReset().mockResolvedValue('saved')
})

test('timeline: this week to log, a card per logged week, weeks without values share one line that opens', async () => {
  await show()
  expect(row(54)).toHaveTextContent('8 Jan · this weekLog it')
  expect(row(53)).toHaveTextContent('1 Jan99.0 kg111 cmsame')
  expect(row(52)).toHaveTextContent('25 Dec 2000100.0 kg26.1 % fat111 cm−1')
  expect(row(51)).toHaveTextContent('112 cm−18')
  expect(row(0)).toHaveTextContent('130 cmstart')
  expect(row(30)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '50 weeks not logged' }))
  expect(row(30)).toHaveTextContent('Log it')
  fireEvent.click(row(30))
  expect(screen.getByRole('heading', { name: /^Week 30/ })).toBeInTheDocument()
})

test('timeline: a higher waist is yellow; the newest 6 logged weeks first, a button shows the rest', async () => {
  await show(Array.from({ length: 9 }, (_, i) => full(45 + i, weekStartOf(45 + i, '1999-12-28'), { waist_cm: 100 + i })))
  expect(row(53).querySelector('.tl__bar')).toHaveClass('tl__bar--up')
  expect(document.querySelectorAll('.tl__week')).toHaveLength(6)
  fireEvent.click(screen.getByRole('button', { name: 'Show all 9 logged weeks' }))
  expect(document.querySelectorAll('.tl__week')).toHaveLength(9)
})

async function openLog() {
  await show()
  fireEvent.click(screen.getByRole('button', { name: /Log this week/ }))
}
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const type = (label: string, v: string) => fireEvent.input(input(label), { target: { value: v } })

test('live body fat updates while typing neck and waist', async () => {
  await openLog()
  expect(screen.getByTestId('live-bf')).toHaveTextContent('–')
  type('Neck (cm)', '40')
  type('Waist (cm)', '100')
  expect(screen.getByTestId('live-bf')).toHaveTextContent('26.9%')
})

test('comma decimal accepted', async () => {
  await openLog()
  type('Weight (kg)', '101,5')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveWeek).toHaveBeenCalled())
  expect(saveWeek.mock.calls[0][2].weight_kg).toBe(101.5)
})

test('save sends the 7 values', async () => {
  await openLog()
  type('Weight (kg)', '100')
  type('Neck (cm)', '40')
  type('Chest (cm)', '110')
  type('Bicep (cm)', '35')
  type('Waist (cm)', '100')
  type('Hip (cm)', '105')
  type('Thigh (cm)', '60')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveWeek).toHaveBeenCalledTimes(1))
  expect(saveWeek).toHaveBeenCalledWith(54, '2001-01-08', {
    weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: 100, hip_cm: 105, thigh_cm: 60,
  })
  expect(await screen.findByText('Saved')).toBeInTheDocument()
})

test('offline save says "Saved offline · will sync"', async () => {
  saveWeek.mockResolvedValue('queued')
  await openLog()
  type('Weight (kg)', '100')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved offline · will sync')).toBeInTheDocument()
})

test('save error is shown verbatim in an alert', async () => {
  saveWeek.mockRejectedValue(new Error('new row violates row-level security policy'))
  await openLog()
  type('Weight (kg)', '100')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/^new row violates row-level security policy$/)
})

test('load error is shown verbatim in an alert', async () => {
  listWeeks.mockRejectedValue(new Error('JWT expired'))
  render(<Measurements now={NOW} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^JWT expired$/)
})

const top = (name: string) => screen.getByTestId(`top-${name}`)

test('top cards: waist, weight and body fat against the reading before, named by its date', async () => {
  await show()
  // Waist: 111 this time and last; weight 99 (1 Jan) after 100; body fat was not worked out in week 53.
  expect(top('waist_cm')).toHaveTextContent('Waist0 since 25 Dec 2000111cm')
  expect(top('waist_cm').dataset.trend).toBe('same')
  expect(top('waist_cm')).toHaveTextContent('19 cm down11 cm to 100')
  expect(top('weight_kg')).toHaveTextContent('Weight99.0kg−1 since 25 Dec 2000−1 since start')
  expect(top('weight_kg').dataset.trend).toBe('better')
  expect(top('body_fat')).toHaveTextContent('26.1%−0.4 since 18 Dec 2000')
  expect(top('rest')).toHaveTextContent('40Neck109Chest36Bicep105Hip60Thigh')
})

test('top cards: a higher waist is "worse"; the first target counts before the goal', async () => {
  setSettings({ ...SETTINGS, waist_pace_cm: 105, waist_pace_by: '2001-06-30' })
  await show([full(52, '2000-12-25', { waist_cm: 123 }), full(40, '2000-10-02', { waist_cm: 122 })])
  expect(top('waist_cm').dataset.trend).toBe('worse')
  expect(top('waist_cm')).toHaveTextContent('+1 since 2 Oct 2000')
  expect(screen.getByTestId('top-goal')).toHaveTextContent('1 cm up18 cm to 105')
})

test('nothing logged yet: it says so', async () => {
  await show([])
  expect(screen.getByText('No measurements yet')).toBeInTheDocument()
})

test('tapping a past week opens the form prefilled with its values', async () => {
  await show()
  fireEvent.click(row(52))
  expect(screen.getByRole('heading', { name: /Week 52/ })).toBeInTheDocument()
  expect(input('Waist (cm)').value).toBe('111')
  expect(input('Chest (cm)').value).toBe('109')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveWeek).toHaveBeenCalled())
  expect(saveWeek.mock.calls[0][0]).toBe(52)
  expect(saveWeek.mock.calls[0][1]).toBe('2000-12-25')
})

test('waist goal text', async () => {
  await show()
  expect(screen.getByTestId('waist-goal')).toHaveTextContent('19 down · 11 to go')
  expect(screen.getByText('Waist to 95–100 cm')).toBeInTheDocument()
})

test('no settings: no waist goal, body fat asks for a height, weeks still counted from the stored week 0', async () => {
  setSettings({})
  await openLog()
  expect(screen.queryByTestId('waist-goal')).toBeNull()
  expect(screen.getByRole('heading', { name: /^Week 54/ })).toBeInTheDocument()
  expect(screen.getByText('Body fat needs your height (settings)')).toBeInTheDocument()
  type('Neck (cm)', '40')
  type('Waist (cm)', '100')
  expect(screen.getByTestId('live-bf')).toHaveTextContent('–')
})

test('log button reads "Done" when the current week is complete', async () => {
  await show([full(54, '2001-01-08'), ...base])
  expect(screen.getByRole('button', { name: /Done/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Log this week/ })).toBeNull()
})

test('log opens the current week form', async () => {
  listWeeks.mockResolvedValue(base)
  render(<Measurements now={NOW} log />)
  expect(await screen.findByRole('heading', { name: /^Week 54/ })).toBeInTheDocument()
})

test('month highlights that month\'s rows', async () => {
  listWeeks.mockResolvedValue(base)
  render(<Measurements now={NOW} month="2001-01" />)
  await screen.findByTestId('timeline')
  expect(row(54)).toHaveClass('is-hit')
  expect(row(53)).toHaveClass('is-hit')
  expect(row(52)).not.toHaveClass('is-hit') // 25.12.2000
})

// --- saved copy first ---

test('paints the saved weeks before the server answers', () => {
  peekWeeks.mockReturnValue(base)
  listWeeks.mockReturnValue(new Promise(() => {}))
  render(<Measurements now={NOW} />)
  expect(screen.getByTestId('timeline')).toBeInTheDocument()
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('a server error keeps the weeks and shows the alert', async () => {
  peekWeeks.mockReturnValue(base)
  listWeeks.mockRejectedValue(new Error('boom'))
  render(<Measurements now={NOW} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(screen.getByTestId('timeline')).toBeInTheDocument()
})

test('F7 measurement weeks: tap a week, Trash empties its values; Undo saves them back ', async () => {
  await show()
  fireEvent.click(row(53))
  fireEvent.click(screen.getByRole('button', { name: /Trash: empty week 53/ }))
  await waitFor(() => expect(saveWeek).toHaveBeenCalledWith(53, '2001-01-01', expect.objectContaining({ weight_kg: null, waist_cm: null })))
  expect(row(53)).toBeNull() // now one of the weeks not logged
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveWeek).toHaveBeenLastCalledWith(53, '2001-01-01', expect.objectContaining({ weight_kg: 99, waist_cm: 111 })))
  await waitFor(() => expect(row(53)).toHaveTextContent('111 cm'))
})

test('F7: an empty week has no Trash', async () => {
  await show()
  fireEvent.click(row(54))
  expect(screen.queryByRole('button', { name: /Trash: empty/ })).toBeNull()
})

test('pace card: hidden until a goal is set', async () => {
  await show()
  expect(screen.queryByTestId('pace')).toBeNull()
})

test('pace card: the whole past and the predicted month', async () => {
  setSettings({ ...SETTINGS, waist_pace_cm: 100, waist_pace_by: '2001-06-30' })
  await show()
  const card = screen.getByTestId('pace')
  // 130 on 03.01.2000 → 111 on 07.01.2001 = 0.36 cm a week; 11 cm more takes about 31 weeks: Aug 2001.
  expect(card).toHaveAttribute('data-status', 'late')
  expect(card).toHaveTextContent('100 cm predictedAug 2001')
  expect(screen.getByTestId('pace-status')).toHaveTextContent('6 weeks after your target, 30 Jun 2001')
  expect(screen.getByTestId('pace-status')).toHaveTextContent('At your average since Jan 2000: −0.4 cm a week')
  expect(card).toHaveTextContent('Next step: 110 cm1 cm to go')
})

// --- 26.12: closing the log, editing the goal ---

const saveWaistGoal = vi.hoisted(() => vi.fn())
vi.mock('../../data/settings', async (orig) => ({ ...(await orig<object>()), saveWaistGoal }))

test('the log button closes the form too, and typed numbers are still there when it opens again', async () => {
  await openLog()
  type('Weight (kg)', '98')
  const btn = screen.getByRole('button', { name: 'Close · week 54' })
  expect(btn).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(btn)
  expect(input('Weight (kg)')).not.toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /Log this week/ }))
  expect(input('Weight (kg)')).toBeVisible()
  expect(input('Weight (kg)').value).toBe('98')
  // Another week open: the button goes to this week instead of closing.
  fireEvent.click(row(53))
  fireEvent.click(screen.getByRole('button', { name: /Log this week/ }))
  expect(screen.getByRole('heading', { name: /^Week 54/ })).toBeVisible()
})

test('the waist goal and the first target are edited on the page', async () => {
  saveWaistGoal.mockReset().mockResolvedValue('saved')
  setSettings({ ...SETTINGS, waist_pace_cm: 105, waist_pace_by: '2001-06-30' })
  await show()
  fireEvent.click(screen.getByRole('button', { name: 'Waist to 95–100 cm, edit goal' }))
  expect([input('Goal from (cm)').value, input('Goal to (cm)').value, input('First target on the way (cm)').value]).toEqual(['95', '100', '105'])
  type('Goal from (cm)', '110')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Goal: "from" is above "to"')
  expect(saveWaistGoal).not.toHaveBeenCalled()
  type('Goal from (cm)', '92,5')
  fireEvent.change(screen.getByLabelText('Target month'), { target: { value: '9' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveWaistGoal).toHaveBeenCalledWith({ waist_goal_cm: 100, waist_goal_low_cm: 92.5, waist_pace_cm: 105, waist_pace_by: '2001-09-30' }))
  expect(await screen.findByText('Goal saved')).toBeInTheDocument()
})

test('no goal yet: a button sets one', async () => {
  setSettings({})
  await show()
  fireEvent.click(screen.getByRole('button', { name: '+ Waist goal' }))
  expect(screen.getByRole('form', { name: 'Waist goal' })).toBeInTheDocument()
})
