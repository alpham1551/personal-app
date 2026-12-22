import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Icon } from './icons'
import { daysOf, last7, move, MONTH_SHORT, period, weekdayIdx, yearCells, type HistoryView } from './historyPeriod'

/** good/warn/late/open = a Life energy zone (open = today, still in progress); done/miss = one check, exercise or workout; none = no data or future. */
export type CellState = 'good' | 'warn' | 'late' | 'open' | 'done' | 'miss' | 'none'
const SAY: Record<CellState, string> = { good: 'over 90% done', warn: 'over 50% done', late: '50% or less done', open: 'in progress', done: 'done', miss: 'not done', none: 'no data' }
const WD1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** "Sat 19 Dec 2026" (day, month, year: 20.12). */
export const longDate = (iso: string) => LONG.format(new Date(`${iso}T12:00:00Z`)).replace(',', '')

type Props = {
  today: string
  /** The first day with data: ◀ stops on the period that holds it. */
  first: string
  filters: { value: string; label: string }[]
  /** The square's colour for a day under a filter (days after today are drawn as no data here). */
  cell: (day: string, filter: string) => CellState
  /** What a tapped day held (Month and Week views). */
  detail: (day: string, filter: string) => ComponentChildren
  /** Called with each period shown, so the screen can load that whole range. */
  onRange?: (start: string, end: string) => void
  /** 21.12: opens on Week, and Week = the last 7 days up to today (◀ ▶ move 7 days) instead of Monday–Sunday. */
  recent?: boolean
}

/**
 * One shared History grid (F4): GitHub style, one square per day. View Year / Month / Week, a filter
 * dropdown and ◀ ▶ in one row above it. Opens on Month, the current month, the first filter
 * (`recent`: on the last 7 days).
 * The year fits 360 px with no sideways scrolling (53 columns of ~5 px squares).
 */
export function HistoryGrid({ today, first, filters, cell, detail, onRange, recent = false }: Props) {
  const [view, setView] = useState<HistoryView>(recent ? 'week' : 'month')
  /** null = the period that holds today, also after midnight. */
  const [moved, setMoved] = useState<string | null>(null)
  const anchor = moved ?? today
  const [filter, setFilter] = useState(filters[0]?.value ?? '')
  const [sel, setSel] = useState<string | null>(null)
  const p = recent && view === 'week' ? last7(anchor) : period(view, anchor)
  useEffect(() => { onRange?.(p.start, p.end) }, [p.start, p.end])

  const state = (d: string): CellState => (d > today || d < first ? 'none' : cell(d, filter))
  const prevOff = p.start <= first, nextOff = p.end >= today
  const overall = filter === 'overall'
  const go = (dir: -1 | 1) => { const to = move(view, anchor, dir); setMoved(to >= today ? null : to); setSel(null) }

  let grid: ComponentChildren
  if (view === 'year') {
    const y = yearCells(Number(p.title))
    grid = (
      <div class="ya" role="img" aria-label={`${p.title}, one square per day`} data-testid="hist-year">
        {MONTH_SHORT.map((m, k) => <span key={m} class="ya__m" style={{ left: `${(y.monthCol[k] / y.cols * 100).toFixed(2)}%` }}>{m[0]}</span>)}
        <div class="ya__grid" style={{ gridTemplateColumns: `repeat(${y.cols}, minmax(0, 1fr))` }}>
          {y.cells.map((d, i) => <i key={i} class={d ? `c-${state(d)}${d === today ? ' c-today' : ''}` : 'c-out'} data-day={d ?? undefined} />)}
        </div>
      </div>
    )
  } else {
    const days = daysOf(p)
    const btn = (d: string, inner: ComponentChildren) => {
      const st = state(d)
      return (
        <button key={d} type="button" class={`g-${st}${d === today ? ' is-tday' : ''}${d === sel ? ' is-sel' : ''}`} data-day={d} data-state={st}
          aria-label={`${longDate(d)}, ${SAY[st]}`} aria-pressed={d === sel ? 'true' : 'false'} onClick={() => setSel(d === sel ? null : d)}>{inner}</button>
      )
    }
    grid = view === 'month' ? (
      <>
        <div class="hm__wd" aria-hidden="true">{WD1.map((x, i) => <span key={i}>{x}</span>)}</div>
        <div class="hm__grid" data-testid="hist-month">
          {Array.from({ length: weekdayIdx(p.start) }, (_, i) => <span key={`b${i}`} />)}
          {days.map((d) => btn(d, Number(d.slice(8))))}
        </div>
      </>
    ) : (
      <div class="hw__grid" data-testid="hist-week">{days.map((d) => btn(d, <><small>{WD1[weekdayIdx(d)]}</small><b>{Number(d.slice(8))}</b></>))}</div>
    )
  }
  const legend: [string, string][] = overall
    ? [['c-good', 'Over 90%'], ['c-warn', 'Over 50%'], ['c-late', '50% or less'], ['c-none', 'No data']]
    : [['c-done', 'Done'], ['c-miss', 'Not done'], ['c-none', 'No data']]
  const showDay = view !== 'year' && sel && sel >= p.start && sel <= p.end

  return (
    <div class="hist" data-testid="history">
      <div class="hist__ctl">
        <div class="seg3" role="group" aria-label="View">
          {(['year', 'month', 'week'] as const).map((v) => (
            <button key={v} type="button" class={view === v ? 'is-on' : ''} aria-pressed={view === v ? 'true' : 'false'}
              onClick={() => { setView(v); setSel(null); if (recent) setMoved(null) }}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
        <select class="dd" aria-label="Filter" value={filter} onChange={(e) => setFilter((e.target as HTMLSelectElement).value)}>
          {filters.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>
      <div class="hist__nav">
        <button type="button" class="hist__arrow" aria-label="Previous" disabled={prevOff} onClick={() => go(-1)}>
          <Icon name="left" size={22} color={prevOff ? '#3A3F45' : '#FFFFFF'} />
        </button>
        <span class="hist__title" data-testid="hist-title">{p.title}</span>
        <button type="button" class="hist__arrow" aria-label="Next" disabled={nextOff} onClick={() => go(1)}>
          <Icon name="right" size={22} color={nextOff ? '#3A3F45' : '#FFFFFF'} />
        </button>
      </div>
      {grid}
      <div class="hist__legend">{legend.map(([c, t]) => <span key={c}><i class={c} />{t}</span>)}</div>
      {showDay && <div class="hist__day" data-testid="hist-day">{detail(sel!, filter)}</div>}
    </div>
  )
}
