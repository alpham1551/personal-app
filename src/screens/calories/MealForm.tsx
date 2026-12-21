import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteMeal, MEAL_KINDS, saveMeal, type Meal, type MealKind } from '../../data/meals'
import { bucharestTime } from '../../health/measure'
import { hhmm, kindForTime, MEALS_CHANGED } from './format'

/** Whole number 0..10000, else an error message. */
export function parseKcal(s: string): number | string {
  const t = s.trim()
  if (t === '') return 'Kcal: enter a number'
  if (!/^\d+$/.test(t)) return 'Kcal: whole number, 0 or more'
  const n = Number(t)
  return n > 10000 ? 'Kcal: 10,000 or less' : n
}

type Props = {
  day: string; now: Date; editing: Meal | null; focus: boolean; onDone: () => void
  /** Changes to put the cursor in Kcal again (e.g. "Add a meal on Sat 19"). */
  focusKey?: number
  /** Shown above the form when the meal goes to another day than today, with a way back. */
  dayNote?: { label: string; onToday: () => void } | null
}

export function MealForm({ day, now, editing, focus, onDone, focusKey = 0, dayNote }: Props) {
  const [kind, setKind] = useState<MealKind | ''>(kindForTime(hhmm(now)) ?? '')
  const [kcalText, setKcal] = useState('')
  const [time, setTime] = useState(hhmm(now))
  // A new meal's type follows its time until the picker is changed by hand.
  const [picked, setPicked] = useState(false)
  const startNew = (t: string) => { setKind(kindForTime(t) ?? ''); setKcal(''); setTime(t); setPicked(false) }
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const kcalRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setError('')
    if (editing) {
      setStatus('')
      setKind(editing.kind ?? ''); setKcal(String(editing.kcal)); setTime(hhmm(new Date(editing.eaten_at)))
    } else {
      startNew(hhmm(now))
    }
  }, [editing?.id])
  // 21.12: the pop-up opens with the cursor in Kcal, so a number + Enter adds the meal (type comes from the time).
  useEffect(() => {
    const el = kcalRef.current
    if (!el || !(focus || editing || focusKey)) return
    el.focus({ preventScroll: true })
    if (editing) el.select()
  }, [focus, editing?.id, focusKey])

  const changed = () => window.dispatchEvent(new Event(MEALS_CHANGED))

  async function onSubmit(e: Event) {
    e.preventDefault()
    setStatus(''); setError('')
    const k = parseKcal(kcalText)
    const errs: string[] = []
    // An old meal (typed name, no type) can be saved as it is; a new one needs a type.
    const keepOld = !!editing && !editing.kind && !kind
    if (!kind && !keepOld) errs.push('Meal type: pick one')
    if (typeof k === 'string') errs.push(k)
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) errs.push('Time: HH:MM')
    if (errs.length) { setError(errs.join('\n')); return }
    const meal: Meal = {
      id: editing?.id ?? crypto.randomUUID(), day, kcal: k as number,
      name: keepOld ? editing!.name : kind, kind: keepOld ? null : kind as MealKind,
      eaten_at: bucharestTime(day, time).toISOString(),
    }
    setBusy(true)
    try {
      const r = await saveMeal(meal)
      setStatus(r === 'saved' ? 'Saved' : 'Saved offline · will sync')
      if (!editing) startNew(hhmm(new Date()))
      changed()
      if (editing) onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function onDelete() {
    if (!editing) return
    setStatus(''); setError('')
    setBusy(true)
    try {
      const r = await deleteMeal(editing.id)
      setStatus(r === 'saved' ? 'Deleted' : 'Deleted offline · will sync')
      changed()
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form class="meal-form" onSubmit={onSubmit} aria-label={editing ? 'Edit meal' : 'Type a meal'}>
      {dayNote && !editing && (
        <p class="meal-form__day" data-testid="meal-form-day">Adding to {dayNote.label}
          <button type="button" class="link-btn" onClick={dayNote.onToday}>Back to today</button>
        </p>
      )}
      <label class="meal-form__field meal-form__field--name">Meal type
        <select class="dd" value={kind} onChange={(e) => { setKind((e.target as HTMLSelectElement).value as MealKind | ''); setPicked(true) }}>
          <option value="" disabled>{editing && !editing.kind ? editing.name : 'Pick a type'}</option>
          {MEAL_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </label>
      <div class="meal-form__pair">
        <label class="meal-form__field">Kcal
          <input ref={kcalRef} type="text" inputMode="numeric" enterKeyHint="done" autocomplete="off" value={kcalText}
            onInput={(e) => setKcal((e.target as HTMLInputElement).value)} />
        </label>
        <label class="meal-form__field">Time
          <input type="text" inputMode="numeric" autocomplete="off" value={time} placeholder="HH:MM"
            onInput={(e) => {
              const t = (e.target as HTMLInputElement).value
              setTime(t)
              const k = kindForTime(t)
              if (!editing && !picked && k) setKind(k)
            }} />
        </label>
      </div>
      <div class="meal-form__actions">
        <button type="submit" class="btn-primary" disabled={busy}>{editing ? 'Save' : 'Add'}</button>
        {editing && <button type="button" class="btn-secondary" disabled={busy} onClick={onDelete}>Delete</button>}
        {editing && <button type="button" class="btn-secondary" disabled={busy} onClick={onDone}>Cancel</button>}
      </div>
      {status && <p class="week-form__status" role="status">{status}</p>}
      {error && <p class="alert" role="alert">{error}</p>}
    </form>
  )
}
