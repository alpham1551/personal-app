import { move, period, weekdayIdx, yearCells } from './historyPeriod'

test('periods and their titles', () => {
  expect(period('year', '2026-12-20')).toEqual({ start: '2026-01-01', end: '2026-12-31', title: '2026' })
  expect(period('month', '2026-12-20')).toEqual({ start: '2026-12-01', end: '2026-12-31', title: 'December 2026' })
  expect(period('month', '2028-02-10').end).toBe('2028-02-29')
  expect(period('week', '2026-12-20')).toEqual({ start: '2026-12-14', end: '2026-12-20', title: '14–20 Dec 2026' })
  expect(period('week', '2026-12-31').title).toBe('28 Dec – 3 Jan 2027')
})

test('moving one period back and forward', () => {
  expect(move('month', '2027-01-31', -1)).toBe('2026-12-01')
  expect(move('month', '2026-01-31', 1)).toBe('2026-02-01')
  expect(move('year', '2026-12-20', -1)).toBe('2025-01-01')
  expect(move('week', '2026-12-20', -1)).toBe('2026-12-13')
})

test('year layout A: every day once, 7 rows, Monday on top, at most 54 columns', () => {
  for (const y of [2026, 2028]) {
    const { cols, cells } = yearCells(y)
    const days = cells.filter(Boolean)
    expect(days).toHaveLength(y === 2028 ? 366 : 365)
    expect(new Set(days).size).toBe(days.length)
    expect(cols).toBeGreaterThanOrEqual(53)
    expect(cols).toBeLessThanOrEqual(54)
    cells.forEach((d, i) => { if (d) expect(weekdayIdx(d)).toBe(i % 7) })
  }
})
