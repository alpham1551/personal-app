import { useEffect, useState } from 'preact/hooks'
import { dayTotals } from '../../data/meals'
import { HistoryChart } from '../../ui/HistoryChart'
import { dayState } from './history'
import { kcal, MEALS_CHANGED } from './format'

const SAY = { good: 'under budget', warn: 'over budget', none: 'no meals' } as const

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

/** Calories in the shared history: blue = at or under the budget, yellow = over, no bar = no meals. The pop-up lists the picked day's meals. */
export function CalorieHistory({ today, targetOn, first, todayKcal, selected, onSelect }: Props) {
  const [range, setRange] = useState<[string, string] | null>(null)
  const [totals, setTotals] = useState<Record<string, number>>({})
  const [error, setError] = useState('')
  const [from, to] = range ?? []

  useEffect(() => {
    if (!from || !to) return
    let live = true
    const load = () => dayTotals(from, to).then(
      (t) => { if (live) { setError(''); setTotals(t) } },
      (e) => { if (live) setError(e instanceof Error ? e.message : String(e)) },
    )
    void load()
    window.addEventListener(MEALS_CHANGED, load)
    return () => { live = false; window.removeEventListener(MEALS_CHANGED, load) }
  }, [from, to])

  const value = (d: string) => (d === today && todayKcal !== undefined ? todayKcal : totals[d] ?? 0)
  const state = (d: string) => dayState(value(d), targetOn(d))
  return (
    <HistoryChart today={today} first={first} state={state} value={value} targetOn={targetOn} selected={selected} onSelect={onSelect}
      onRange={(a, b) => setRange([a, b])} error={error}
      text={(d) => (value(d) ? kcal(value(d)) : '')}
      say={(d) => `${value(d) ? `${kcal(value(d))} kcal, ` : ''}${SAY[state(d)]}`}
      legend={(t) => [['good', t == null ? 'Under target' : `Under ${kcal(t)}`], ['warn', 'Over'], ['none', 'No meals']]} />
  )
}
