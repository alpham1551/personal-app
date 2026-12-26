import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { HistoryChart, type CellState } from './HistoryChart'

const SAY: Record<CellState, string> = { good: '80% or more done', warn: 'over 50% done', late: '50% or less done', open: 'in progress', done: 'done', half: 'half done', miss: 'not done', none: 'no data' }

type Props = {
  today: string
  first: string
  filters: { value: string; label: string }[]
  /** The bar's colour for a day under a filter. */
  cell: (day: string, filter: string) => CellState
  /** Share done (0–1) under the "overall" filter: the bar's height, with the target line at 80%. */
  share?: (day: string) => number
  /** What a day held: today by default, else the tapped day. */
  detail: (day: string, filter: string) => ComponentChildren
  /** The filter whose days can also be half done. */
  halfOn?: string
  onRange?: (start: string, end: string) => void
}

/** The shared history with a filter: Life energy's share done per day, or done / not done for one check, exercise or workout. */
export function HistoryGrid({ today, first, filters, cell, share, detail, halfOn, onRange }: Props) {
  const [filter, setFilter] = useState(filters[0]?.value ?? '')
  const [sel, setSel] = useState<string | null>(null)
  const overall = filter === 'overall' && !!share
  const state = (d: string) => cell(d, filter)
  const pct = (d: string) => (state(d) === 'none' ? 0 : Math.round(share!(d) * 100))
  const shown = sel ?? today
  return (
    <>
      <HistoryChart today={today} first={first} state={state} selected={shown} onSelect={setSel} onRange={(a, b) => onRange?.(a, b)}
        value={overall ? pct : (d) => (state(d) === 'done' ? 1 : state(d) === 'half' ? 0.5 : 0)}
        text={(d) => (overall ? (state(d) === 'none' ? '' : `${pct(d)}%`) : state(d) === 'done' ? '✓' : state(d) === 'half' ? '½' : '')}
        say={(d) => SAY[state(d)]}
        targetOn={overall ? () => 80 : undefined}
        legend={() => (overall
          ? [['good', '80% or more'], ['warn', 'Over 50%'], ['late', '50% or less'], ['none', 'No data']]
          : [['done', 'Done'], ...(filter === halfOn ? [['half', 'Half done'] as [CellState, string]] : []), ['miss', 'Not done'], ['none', 'No data']])}>
        <select class="dd" aria-label="Filter" value={filter} onChange={(e) => setFilter((e.target as HTMLSelectElement).value)}>
          {filters.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </HistoryChart>
      <div class="hist__day" data-testid="hist-day">{detail(shown, filter)}</div>
    </>
  )
}
