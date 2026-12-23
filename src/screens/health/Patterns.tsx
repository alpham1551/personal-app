import { useEffect, useState } from 'preact/hooks'
import { listDays } from '../../data/checkins'
import { budgetOn, dayTotals, getBudget, type Budget } from '../../data/meals'
import { listWorkoutsBetween, WORKOUTS_CHANGED } from '../../data/workouts'
import { findPatterns, MIN_DAYS, PATTERN_DAYS, type Finding } from '../../health/patterns'
import type { DayChecks, EnergyDef } from '../../health/checks'
import { addDaysIso, workoutDays } from '../../health/workouts'
import { SectionLabel } from '../../ui/SectionLabel'
import { kcal, MEALS_CHANGED } from '../calories/format'
import './insights.css'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
type Data = { totals: Record<string, number>; days: Record<string, DayChecks>; wdays: Set<string>; budget: Budget }

function Bar({ label, value, top }: { label: string; value: number; top: number }) {
  return (
    <div class="pat__bar">
      <span>{label}</span><b>{kcal(value)}</b>
      <i><i style={{ width: `${Math.round((value / top) * 100)}%` }} /></i>
    </div>
  )
}

function FoundCard({ f }: { f: Finding }) {
  const top = Math.max(f.with, f.without)
  return (
    <div class={`pat pat--${f.diff < 0 ? 'good' : 'warn'}`} data-testid="pattern" data-item={f.id}>
      <span class="pat__name">{f.title}</span>
      <b class="pat__big">{kcal(Math.abs(f.diff))} kcal {f.diff < 0 ? 'less' : 'more'}</b>
      <Bar label="Days with" value={f.with} top={top} />
      <Bar label="Days without" value={f.without} top={top} />
      <span class="pat__days">From {f.days} days</span>
    </div>
  )
}

/** 22.12: which habit goes with eating less. Sits under the history, so nothing above it moves while it loads. */
export function Patterns({ today, items }: { today: string; items: EnergyDef[] }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const from = addDaysIso(today, -PATTERN_DAYS), to = addDaysIso(today, -1)
    const load = () => Promise.all([dayTotals(from, to), listDays(from, to), listWorkoutsBetween(from, to), getBudget()]).then(
      ([totals, days, ws, budget]) => { if (live) { setError(''); setData({ totals, days, wdays: workoutDays(ws), budget }) } },
      (e) => { if (live) setError(e instanceof Error ? e.message : String(e)) },
    )
    void load()
    window.addEventListener(MEALS_CHANGED, load)
    window.addEventListener(WORKOUTS_CHANGED, load)
    return () => { live = false; window.removeEventListener(MEALS_CHANGED, load); window.removeEventListener(WORKOUTS_CHANGED, load) }
  }, [today])

  const p = data && findPatterns({ totals: data.totals, days: data.days, workoutDays: data.wdays, items, budget: (d) => budgetOn(data.budget, d), today })
  return (
    <>
      <SectionLabel text="What good days share" />
      {error && <p class="alert" role="alert">{error}</p>}
      {p && !p.ready && (
        <div class="pat" data-testid="patterns-wait">
          <span class="pat__name">Full days of meals</span>
          <b class="pat__big">{p.usable} of {MIN_DAYS}</b>
          <div class="pat__bar"><i><i style={{ width: `${Math.round((p.usable / MIN_DAYS) * 100)}%` }} /></i></div>
        </div>
      )}
      {p?.ready && !p.found.length && !p.weekday && <p class="soon">No clear pattern in {p.usable} days</p>}
      {p?.found.map((f) => <FoundCard key={f.id} f={f} />)}
      {p?.weekday && (
        <div class="pat" data-testid="pattern-weekday">
          <span class="pat__name">Highest day</span>
          <b class="pat__big">{WEEKDAYS[p.weekday.weekday]}</b>
          <Bar label={WEEKDAYS[p.weekday.weekday]} value={p.weekday.avg} top={p.weekday.avg} />
          <Bar label="Other days" value={p.weekday.others} top={p.weekday.avg} />
        </div>
      )}
      {!!p && (p.found.length > 0 || p.weekday) && <p class="pat__note">These go together. It does not prove a cause.</p>}
    </>
  )
}
