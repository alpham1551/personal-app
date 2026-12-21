import { fireEvent, render, screen } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { clamp, DatePicker, toIso, toParts, type Parts } from './DatePicker'

test('parts ⇄ iso; a day past the month end is clamped', () => {
  expect(toParts('2026-12-31')).toEqual({ y: 2026, m: 12, d: 31 })
  expect(toParts('')).toEqual({ d: null, m: null, y: null })
  expect(toIso({ d: 1, m: 2, y: 2027 })).toBe('2027-02-01')
  expect(toIso({ d: 1, m: 2, y: null })).toBe('')
  expect(clamp({ d: 31, m: 4, y: 2026 })).toEqual({ d: 30, m: 4, y: 2026 })
  expect(clamp({ d: 29, m: 2, y: 2027 })).toEqual({ d: 28, m: 2, y: 2027 })
  expect(clamp({ d: 29, m: 2, y: null })).toEqual({ d: 29, m: 2, y: null })
})

function Harness({ start, onChange }: { start: Parts; onChange: (p: Parts) => void }) {
  const [p, setP] = useState(start)
  return <DatePicker label="Date" value={p} onChange={(x) => { setP(x); onChange(x) }} years={[2026, 2027]} yearOptional />
}

test('three dropdowns in day, month, year order; changing the month keeps the day valid', () => {
  const seen: Parts[] = []
  render(<Harness start={{ d: 31, m: 3, y: 2026 }} onChange={(p) => seen.push(p)} />)
  const selects = screen.getAllByRole('combobox')
  expect(selects.map((s) => s.getAttribute('aria-label'))).toEqual(['Date day', 'Date month', 'Date year'])
  fireEvent.change(screen.getByLabelText('Date month'), { target: { value: '4' } })
  expect(seen.at(-1)).toEqual({ d: 30, m: 4, y: 2026 })
  fireEvent.change(screen.getByLabelText('Date year'), { target: { value: '' } })
  expect(seen.at(-1)).toEqual({ d: 30, m: 4, y: null })
  expect(screen.getByRole('option', { name: 'Year —' })).toBeInTheDocument()
})
