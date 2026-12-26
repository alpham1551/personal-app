import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Icon } from './icons'
import { daysOf, move, MONTH_SHORT, period, weekdayIdx, yearCells, type HistoryView } from './historyPeriod'

const WD1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const LONG = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** "Sat 19 Dec 2026" (day, month, year: 20.12). */
export const longDate = (iso: string) => LONG.format(new Date(`${iso}T12:00:00Z`)).replace(',', '')

/**
 * good/warn/late/open = a zone (open = today, still in progress); done/miss = one check, exercise or
 * workout; half = Hobbies half done; none = no data or future.
 */
export type CellState = 'good' | 'warn' | 'late' | 'open' | 'done' | 'half' | 'miss' | 'none'

/** Bar area: the (highest) target line sits at LINE px, bars stop at CAP px, a day with data but 0 shows a STUB. */
const LINE = 104, CAP = 126, STUB = 4

type Props = {
  today: string
  /** The first day with data: ◀ stops on the period that holds it. */
  first: string
  /** Asked only for days from `first` to today. */
  state: (day: string) => CellState
  value: (day: string) => number
  /** Written above the bar in Week. */
  text: (day: string) => string
  /** Read out after the date. */
  say: (day: string) => string
  /** The dashed line, on the same scale as `value`; it may differ per day. None = no line, a full bar is 1. */
  targetOn?: (day: string) => number
  /** `target` = the one target of the days shown; null = none, or it changed in between. */
  legend: (target: number | null) => [CellState, string][]
  selected: string
  /** null = back to the default day. */
  onSelect: (day: string | null) => void
  /** Called with each period shown, so the screen can load that whole range. */
  onRange: (start: string, end: string) => void
  error?: string
  /** Under the Week / Month / Year buttons: a filter. */
  children?: ComponentChildren
}

/**
 * 26.12: the one look of every history (Calories, Life energy, Workouts): Week (Mon–Sun bars), Month
 * (one bar per day), Year (one square per day, GitHub style). Opens on Week, the current week. Tapping a
 * bar or square picks that day; tapping it again goes back to the default day.
 */
export function HistoryChart({ today, first, state: stateOf, value: valueOf, text, say, targetOn, legend, selected, onSelect, onRange, error, children }: Props) {
  const [view, setView] = useState<HistoryView>('week')
  /** null = the period that holds today, also after midnight. */
  const [moved, setMoved] = useState<string | null>(null)
  const anchor = moved ?? today
  const p = period(view, anchor)
  useEffect(() => { onRange(p.start, p.end) }, [p.start, p.end])

  const off = (d: string) => d > today || d < first
  const state = (d: string): CellState => (off(d) ? 'none' : stateOf(d))
  const prevOff = p.start <= first, nextOff = p.end >= today
  const tap = (d: string) => onSelect(d === selected ? null : d)
  const go = (dir: -1 | 1) => { const to = move(view, anchor, dir); setMoved(to >= today ? null : to); onSelect(null) }
  const days = daysOf(p)
  const targets = targetOn ? days.map(targetOn) : []
  const top = targetOn ? Math.max(...targets) : 1
  const oneTarget = targets.every((t) => t === top)
  const scale = LINE / top
  const height = (d: string, st: CellState) => (st === 'none' ? 0 : Math.max(STUB, Math.min(CAP, Math.round(valueOf(d) * scale))))

  let chart: ComponentChildren
  if (view === 'year') {
    const y = yearCells(Number(p.title))
    chart = (
      <div class="ya" role="img" aria-label={`${p.title}, one square per day`} data-testid="hist-year">
        {MONTH_SHORT.map((m, k) => <span key={m} class="ya__m" style={{ left: `${(y.monthCol[k] / y.cols * 100).toFixed(2)}%` }}>{m[0]}</span>)}
        <div class="ya__grid" style={{ gridTemplateColumns: `repeat(${y.cols}, minmax(0, 1fr))` }}
          onClick={(e) => { const d = (e.target as HTMLElement).dataset.day; if (d && !off(d)) tap(d) }}>
          {y.cells.map((d, i) => <i key={i} class={d ? `c-${state(d)}${d === today ? ' c-today' : ''}${d === selected ? ' is-sel' : ''}` : 'c-out'} data-day={d ?? undefined} data-state={d ? state(d) : undefined} />)}
        </div>
      </div>
    )
  } else {
    const week = view === 'week'
    chart = (
      <>
        <div class={`hbar${week ? '' : ' hbar--month'}`} data-testid={`hist-${view}`}>
          {targetOn && oneTarget && <span class="hbar__line" />}
          {days.map((d, i) => {
            const st = state(d)
            return (
              <button key={d} type="button" class={`hbar__col${d === selected ? ' is-sel' : ''}`} disabled={off(d)} data-day={d} data-state={st}
                aria-label={`${longDate(d)}, ${off(d) ? 'no data' : say(d)}`} aria-pressed={d === selected ? 'true' : 'false'} onClick={() => tap(d)}>
                {!oneTarget && <span class="hbar__step" data-testid="hist-step" style={{ bottom: `${Math.round(targets[i] * scale)}px` }} />}
                {week && <span class="hbar__v">{off(d) ? '' : text(d)}</span>}
                <span class={`hbar__bar hbar__bar--${st}${d === today ? ' is-today' : ''}`} data-testid="hist-bar" data-state={st} style={{ height: `${height(d, st)}px` }} />
              </button>
            )
          })}
        </div>
        <div class={`hbar__days${week ? '' : ' hbar__days--month'}`} aria-hidden="true">
          {days.map((d, i) => (
            <span key={d} class={d === today ? 'is-today' : ''}>
              {week ? <>{WD1[i]}<small>{Number(d.slice(8))}</small></> : (weekdayIdx(d) === 0 || d === p.start ? Number(d.slice(8)) : '')}
            </span>
          ))}
        </div>
      </>
    )
  }

  return (
    <div class="hist" data-testid="history">
      <div class="seg3" role="group" aria-label="View">
        {(['week', 'month', 'year'] as const).map((v) => (
          <button key={v} type="button" class={view === v ? 'is-on' : ''} aria-pressed={view === v ? 'true' : 'false'}
            onClick={() => { setView(v); setMoved(null); onSelect(null) }}>{v[0].toUpperCase() + v.slice(1)}</button>
        ))}
      </div>
      {children}
      <div class="hist__nav">
        <button type="button" class="hist__arrow" aria-label="Previous" disabled={prevOff} onClick={() => go(-1)}>
          <Icon name="left" size={22} color={prevOff ? '#3A3F45' : '#FFFFFF'} />
        </button>
        <span class="hist__title" data-testid="hist-title">{p.title}</span>
        <button type="button" class="hist__arrow" aria-label="Next" disabled={nextOff} onClick={() => go(1)}>
          <Icon name="right" size={22} color={nextOff ? '#3A3F45' : '#FFFFFF'} />
        </button>
      </div>
      {error && <p class="alert" role="alert">{error}</p>}
      {chart}
      <div class="hist__legend">
        {legend(targetOn && oneTarget ? top : null).map(([st, t]) => <span key={st}><i class={`c-${st}`} />{t}</span>)}
        {targetOn && view !== 'year' && <span><i class="hist__line" />Target</span>}
      </div>
    </div>
  )
}
