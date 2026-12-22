import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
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
  await screen.findByRole('table')
}
const row = (n: number) => document.querySelector(`tr[data-week="${n}"]`) as HTMLElement

// Made-up settings.
const SETTINGS = { height_cm: 170, waist_goal_cm: 100, waist_goal_low_cm: 95, measure_start: '1999-12-28' }
const setSettings = (v: object) => localStorage.setItem('cache:settings', JSON.stringify(v))

beforeEach(() => {
  setSettings(SETTINGS)
  listWeeks.mockReset()
  peekWeeks.mockReset().mockReturnValue(null)
  saveWeek.mockReset().mockResolvedValue('saved')
})

test('table shows empty cells as "empty"', async () => {
  await show()
  const cells = within(row(53)).getAllByText('empty')
  expect(cells.length).toBe(6) // neck, chest, bicep, hip, thigh, body fat
  expect(within(row(53)).getByText('99.0')).toBeInTheDocument()
})



test('weeks are listed newest first, every week from 0 to the current one', async () => {
  await show()
  const weeks = [...document.querySelectorAll('tbody tr')].map((r) => Number((r as HTMLElement).dataset.week))
  expect(weeks.length).toBe(55)
  expect(weeks[0]).toBe(54)
  expect(weeks[54]).toBe(0)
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

const trend = (name: string) => screen.getByTestId(`stat-${name}`).dataset.trend

test('change card: lower waist shows blue, higher shows yellow', async () => {
  await show()
  expect(trend('waist_cm')).toBe('better')
  expect(screen.getByTestId('stat-waist_cm')).toHaveClass('stat--better')
  cleanupAndShow([full(52, '2000-12-25', { waist_cm: 123 }), full(51, '2000-12-18', { waist_cm: 122 })])
  await screen.findByRole('table')
  expect(trend('waist_cm')).toBe('worse')
  expect(screen.getByTestId('stat-waist_cm')).toHaveClass('stat--worse')
})

test('change card: higher bicep shows blue, lower shows yellow', async () => {
  await show()
  expect(trend('bicep_cm')).toBe('better')
  cleanupAndShow([full(52, '2000-12-25', { bicep_cm: 34 }), full(51, '2000-12-18', { bicep_cm: 35 })])
  await screen.findByRole('table')
  expect(trend('bicep_cm')).toBe('worse')
})

test('change card: lower chest shows blue', async () => {
  await show()
  expect(trend('chest_cm')).toBe('better')
})

test('change card: unchanged value has no colour', async () => {
  await show()
  expect(trend('neck_cm')).toBe('same')
})

test('tapping a past week opens the form prefilled with its values', async () => {
  await show()
  fireEvent.click(within(row(52)).getByRole('button', { name: 'Edit week 52' }))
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
  expect(screen.getByText(/^All weeks since 28\.12\.1999/)).toBeInTheDocument()
})

test('no settings: no waist goal, body fat asks for a height, weeks still counted from the stored week 0', async () => {
  setSettings({})
  await openLog()
  expect(screen.queryByTestId('waist-goal')).toBeNull()
  expect(screen.getByRole('heading', { name: /^Week 54/ })).toBeInTheDocument()
  expect(screen.getByText(/^All weeks · swipe/)).toBeInTheDocument()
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


import { cleanup } from '@testing-library/preact'
function cleanupAndShow(weeks: Week[]) {
  cleanup()
  listWeeks.mockResolvedValue(weeks)
  render(<Measurements now={NOW} />)
}

test('log opens the current week form', async () => {
  listWeeks.mockResolvedValue(base)
  render(<Measurements now={NOW} log />)
  expect(await screen.findByRole('heading', { name: /^Week 54/ })).toBeInTheDocument()
})

test('month highlights that month\'s rows', async () => {
  listWeeks.mockResolvedValue(base)
  render(<Measurements now={NOW} month="2001-01" />)
  await screen.findByRole('table')
  expect(row(54)).toHaveClass('is-hit')
  expect(row(53)).toHaveClass('is-hit')
  expect(row(52)).not.toHaveClass('is-hit') // 25.12.2000
})

// --- saved copy first ---

test('paints the saved weeks before the server answers', () => {
  peekWeeks.mockReturnValue(base)
  listWeeks.mockReturnValue(new Promise(() => {}))
  render(<Measurements now={NOW} />)
  expect(screen.getByRole('table')).toBeInTheDocument()
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('a server error keeps the weeks and shows the alert', async () => {
  peekWeeks.mockReturnValue(base)
  listWeeks.mockRejectedValue(new Error('boom'))
  render(<Measurements now={NOW} />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/^boom$/)
  expect(screen.getByRole('table')).toBeInTheDocument()
})

test('no "late" anywhere (F2): no late card, no due/late badges; an unlogged week shows empty cells', async () => {
  await show()
  expect(screen.queryByRole('button', { name: /is late/ })).toBeNull()
  expect(within(row(53)).queryByText('late')).toBeNull()
  expect(within(row(54)).queryByText('due')).toBeNull()
  expect(within(row(54)).getAllByText('empty').length).toBeGreaterThan(0)
  expect(screen.getByRole('button', { name: /Log this week · due Sun 23:59/ })).toBeInTheDocument()
})

test('F7 measurement weeks: tap a week, Trash empties its values; Undo saves them back (the table keeps its sideways scroll)', async () => {
  await show()
  fireEvent.click(within(row(53)).getByRole('button', { name: 'Edit week 53' }))
  fireEvent.click(screen.getByRole('button', { name: /Trash: empty week 53/ }))
  await waitFor(() => expect(saveWeek).toHaveBeenCalledWith(53, '2001-01-01', expect.objectContaining({ weight_kg: null, waist_cm: null })))
  expect(within(row(53)).getAllByText('empty')).toHaveLength(8)
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(saveWeek).toHaveBeenLastCalledWith(53, '2001-01-01', expect.objectContaining({ weight_kg: 99, waist_cm: 111 })))
  await waitFor(() => expect(within(row(53)).getAllByText('empty')).toHaveLength(6)) // weight and waist back
})

test('F7: an empty week has no Trash', async () => {
  await show()
  fireEvent.click(within(row(54)).getByRole('button', { name: 'Edit week 54' }))
  expect(screen.queryByRole('button', { name: /Trash: empty/ })).toBeNull()
})

test('pace card: hidden without a milestone, then status, pace and speed', async () => {
  await show()
  expect(screen.queryByTestId('pace')).toBeNull()
})

test('pace card: behind the line is a warning with the weekly pace', async () => {
  setSettings({ ...SETTINGS, waist_pace_cm: 100, waist_pace_by: '2001-12-31', waist_pace_from: '2000-12-24' })
  await show([wk(53, '2001-01-01', { waist_cm: 113 }), ...base.slice(1)])
  const card = screen.getByTestId('pace')
  expect(card).toHaveAttribute('data-status', 'behind')
  // 112 on 24.12.2000 → 100 on 31.12.2001; on 07.01.2001 the line is at 111.5.
  expect(screen.getByTestId('pace-status')).toHaveTextContent('1.5 cm behind the pace')
  expect(screen.getByTestId('pace-status')).toHaveTextContent('0.3 cm a week gets you to 100 cm by 31 Dec 2001')
  expect(card).toHaveTextContent('Next step: 110 cm3 cm to go')
})
