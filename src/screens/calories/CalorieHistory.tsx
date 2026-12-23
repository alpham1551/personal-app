import { useEffect, useState } from 'preact/hooks'
import { dayTotals } from '../../data/meals'
import { Icon } from '../../ui/icons'
import { longDate } from '../../ui/HistoryGrid'
import { daysOf, move, MONTH_SHORT, period, weekdayIdx, yearCells, type HistoryView } from '../../ui/historyPeriod'
import { dayState } from './history'
import { kcal, MEALS_CHANGED } from './format'

const WD1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const SAY = { good: 'under budget', warn: 'over budget', none: 'no meals' } as const
/** Bar area: the (highest) target line sits at LINE px, bars stop at CAP px. */
const LINE = 104, CAP = 126

type Props = {
  today: string
  /** The target that counted on a day (it can change; past days keep theirs). */
  targetOn: (day: string) => number
  /** The first day with a meal: ◀ stops on the period that holds it. */
  first: string
  /** Today's kcal from the live meal list (it already holds unsent changes); undefined = use the server total. */
  todayKcal?: number
  /** The day whose meals are listed. */
  selected: string
  onSelect: (day: string | null) => void
}

/**
 * 21.12 calories history inside the pop-up: Week (Mon–Sun bars), Month (one bar per day), Year (one
 * square per day, GitHub style). Blue = at or under the budget, yellow = over, grey = no meals.
 * Opens on Week, the current week. Tapping a bar or square picks that day, tapping it again goes back
 * to the default day; the pop-up lists its meals.
 */
export function CalorieHistory({ today, targetOn, first, todayKcal, selected, onSelect }: Props) {
  const [view, setView] = useState<HistoryView>('week')
  const [anchor, setAnchor] = useState(today)
  const [totals, setTotals] = useState<Record<string, number>>({})
  const [error, setError] = useState('')
  const p = period(view, anchor)

  useEffect(() => {
    let live = true
    const load = () => dayTotals(p.start, p.end).then(
      (t) => { if (live) { setError(''); setTotals(t) } },
      (e) => { if (live) setError(e instanceof Error ? e.message : String(e)) },
    )
    void load()
    window.addEventListener(MEALS_CHANGED, load)
    return () => { live = false; window.removeEventListener(MEALS_CHANGED, load) }
  }, [p.start, p.end])

  const value = (d: string) => (d === today && todayKcal !== undefined ? todayKcal : totals[d] ?? 0)
  const state = (d: string) => (d > today ? 'none' : dayState(value(d), targetOn(d)))
  const prevOff = p.start <= first, nextOff = p.end >= today
  const off = (d: string) => d > today || d < first
  const tap = (d: string) => onSelect(d === selected ? null : d)
  const go = (dir: -1 | 1) => { setAnchor(move(view, anchor, dir)); onSelect(null) }
  const days = daysOf(p)
  const targets = days.map(targetOn)
  const top = Math.max(...targets)
  const oneTarget = targets.every((t) => t === top)
  const scale = LINE / top

  let chart
  if (view === 'year') {
    const y = yearCells(Number(p.title))
    chart = (
      <div class="ya" role="img" aria-label={`${p.title}, one square per day`} data-testid="cal-year">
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
        <div class={`cal-hist${week ? '' : ' cal-hist--month'}`} data-testid="cal-history">
          {oneTarget && <span class="cal-hist__line" />}
          {days.map((d, i) => {
            const v = value(d), st = state(d)
            return (
              <button key={d} type="button" class={`cal-hist__col${d === selected ? ' is-sel' : ''}`} disabled={off(d)}
                aria-label={`${longDate(d)}, ${v ? `${kcal(v)} kcal, ` : ''}${SAY[st]}`} aria-pressed={d === selected ? 'true' : 'false'}
                onClick={() => tap(d)}>
                {!oneTarget && <span class="cal-hist__step" data-testid="cal-step" style={{ bottom: `${Math.round(targets[i] * scale)}px` }} />}
                {week && <span class="cal-hist__v">{v ? kcal(v) : ''}</span>}
                <span class={`cal-hist__bar cal-hist__bar--${st}${d === today ? ' is-today' : ''}`} data-testid="cal-bar" data-day={d} data-state={st}
                  style={{ height: `${Math.min(CAP, Math.round(v * scale))}px` }} />
              </button>
            )
          })}
        </div>
        <div class={`cal-hist__days${week ? '' : ' cal-hist__days--month'}`} aria-hidden="true">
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
    <div class="hist cal-history">
      <div class="seg3" role="group" aria-label="View">
        {(['week', 'month', 'year'] as const).map((v) => (
          <button key={v} type="button" class={view === v ? 'is-on' : ''} aria-pressed={view === v ? 'true' : 'false'}
            onClick={() => { setView(v); setAnchor(today); onSelect(null) }}>{v[0].toUpperCase() + v.slice(1)}</button>
        ))}
      </div>
      <div class="hist__nav">
        <button type="button" class="hist__arrow" aria-label="Previous" disabled={prevOff} onClick={() => go(-1)}>
          <Icon name="left" size={22} color={prevOff ? '#3A3F45' : '#FFFFFF'} />
        </button>
        <span class="hist__title" data-testid="cal-hist-title">{p.title}</span>
        <button type="button" class="hist__arrow" aria-label="Next" disabled={nextOff} onClick={() => go(1)}>
          <Icon name="right" size={22} color={nextOff ? '#3A3F45' : '#FFFFFF'} />
        </button>
      </div>
      {error && <p class="alert" role="alert">{error}</p>}
      {chart}
      <div class="hist__legend">
        <span><i class="c-good" />{oneTarget ? `Under ${kcal(top)}` : 'Under target'}</span>
        <span><i class="c-warn" />Over</span>
        <span><i class="c-none" />No meals</span>
        {view !== 'year' && <span><i class="cal-legend__line" />Target</span>}
      </div>
    </div>
  )
}
