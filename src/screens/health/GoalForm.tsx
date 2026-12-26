import { useEffect, useRef, useState } from 'preact/hooks'
import { saveWaistGoal, type Settings, type WaistGoal } from '../../data/settings'
import { DatePicker, toIso, toParts, yearRange } from '../../ui/DatePicker'
import { parseInput } from './WeekForm'

/** The database accepts 40 to 250 cm for the first target; the goal follows the same rule. */
const MIN = 40, MAX = 250

/** The typed goal, or what is wrong with it. An empty range or an empty first target is allowed (none set). */
export function parseGoal(from: string, to: string, step: string, by: string, byStarted: boolean): WaistGoal | string {
  const [a, b, c] = [from, to, step].map(parseInput)
  if (a === 'invalid' || b === 'invalid' || c === 'invalid') return 'Enter numbers in cm'
  if ([a, b, c].some((v) => v != null && (v < MIN || v > MAX))) return `Between ${MIN} and ${MAX} cm`
  if (a != null && b != null && a > b) return 'Goal: "from" is above "to"'
  if (byStarted && !by) return 'First target: pick day, month and year'
  if ((c == null) !== !by) return c == null ? 'First target: enter the cm too' : 'First target: pick a date too'
  const high = b ?? a
  if (c != null && high != null && c < high) return 'First target: it is below the goal'
  return { waist_goal_cm: high, waist_goal_low_cm: a != null && a !== high ? a : null, waist_pace_cm: c, waist_pace_by: by || null }
}

type Props = { settings: Settings; year: number; onDone: (result: 'saved' | 'queued' | null) => void }

/** 26.12: the waist goal (a range) and the first target on the way, which the prediction uses. */
export function GoalForm({ settings: s, year, onDone }: Props) {
  const text = (v: number | null) => (v == null ? '' : String(v))
  const [from, setFrom] = useState(text(s.waist_goal_low_cm ?? s.waist_goal_cm))
  const [to, setTo] = useState(text(s.waist_goal_cm))
  const [step, setStep] = useState(text(s.waist_pace_cm))
  const [by, setBy] = useState(toParts(s.waist_pace_by ?? ''))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus() }, [])

  async function onSubmit(e: Event) {
    e.preventDefault()
    setError('')
    const g = parseGoal(from, to, step, toIso(by), !!(by.d || by.m || by.y))
    if (typeof g === 'string') { setError(g); return }
    setBusy(true)
    try { onDone(await saveWaistGoal(g)) } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }
  const field = (label: string, v: string, set: (v: string) => void, first = false) => (
    <label class="meal-form__field">{label}
      <input ref={first ? ref : undefined} type="text" inputMode="decimal" autocomplete="off" value={v} onInput={(e) => set((e.target as HTMLInputElement).value)} />
    </label>
  )
  return (
    <form class="meal-form" onSubmit={onSubmit} aria-label="Waist goal">
      <div class="meal-form__pair">{field('Goal from (cm)', from, setFrom, true)}{field('Goal to (cm)', to, setTo)}</div>
      {field('First target on the way (cm)', step, setStep)}
      <div class="meal-form__field">Reach the first target by
        <DatePicker label="Target" value={by} onChange={setBy} years={yearRange(year, year + 10)} />
      </div>
      <div class="meal-form__actions">
        <button type="submit" class="btn-primary" disabled={busy}>Save</button>
        <button type="button" class="btn-secondary" disabled={busy} onClick={() => onDone(null)}>Cancel</button>
      </div>
      {error && <p class="alert" role="alert">{error}</p>}
    </form>
  )
}
