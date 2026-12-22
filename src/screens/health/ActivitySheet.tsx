import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteWorkout, saveWorkout, type Workout, type WorkoutKind } from '../../data/workouts'
import { activityLabel } from '../../health/workouts'
import { newId, parseNum } from './workoutFormat'
import { DatePicker, toIso, toParts, yearRange } from '../../ui/DatePicker'

type Props = { kind: Exclude<WorkoutKind, 'routine'>; edit?: Workout; today: string; onClose: () => void }

/** Log a free activity (run, shadowboxing, yoga, other): minutes, km for a run, the day. It counts toward the weekly workout target. */
export function ActivitySheet({ kind, edit, today, onClose }: Props) {
  const [name, setName] = useState(edit?.kind === 'other' ? edit.name : '')
  const [minutes, setMinutes] = useState(edit?.minutes != null ? String(edit.minutes) : '')
  const [km, setKm] = useState(edit?.km != null ? String(edit.km) : '')
  const [parts, setParts] = useState(() => toParts(edit?.day ?? today))
  const day = toIso(parts)
  const thisYear = Number(today.slice(0, 4))
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const label = activityLabel(kind)

  const [busy, setBusy] = useState(false)

  async function submit(e: Event) {
    e.preventDefault()
    if (busy) return
    setError('')
    const m = parseNum(minutes)
    if (m == null || m < 1 || m > 1440 || !Number.isInteger(m)) { setError('Minutes: a whole number from 1 to 1440'); return }
    const k = kind === 'run' ? parseNum(km) : null
    if (kind === 'run' && km.trim() && (k == null || k < 0 || k > 300)) { setError('Km: a number from 0 to 300'); return }
    if (kind === 'other' && !name.trim()) { setError('Name what you did'); return }
    if (!day) { setError('Day: pick day, month and year'); return }
    if (day > today) { setError('Day: today or earlier'); return }
    const w: Workout = {
      id: edit?.id ?? newId(), day, kind, routine_id: null, name: kind === 'other' ? name.trim().slice(0, 80) : label,
      started_at: edit?.started_at ?? null, ended_at: edit?.ended_at ?? null, body_kg: null, notes: edit?.notes ?? '', minutes: m, km: k,
      // A recorded run keeps its seconds unless the minutes are changed here.
      seconds: edit && edit.minutes === m ? edit.seconds ?? null : null, exercises: [], finished: true,
    }
    setBusy(true)
    try {
      await saveWorkout(w)
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : String(err))
      return
    }
    onClose()
  }

  function remove() {
    if (!edit) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    deleteWorkout(edit.id).then(onClose, (err) => setError(err instanceof Error ? err.message : String(err)))
  }

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="act-title">
      <form class="wo" onSubmit={submit}>
        <div class="sheet__head">
          <h2 id="act-title" class="sheet__title">{label}</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {kind === 'other' && (
          <label class="wo-field"><span class="wo-field__label">What</span>
            <input ref={first} value={name} maxLength={80} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
        )}
        <div class="wo-pair">
          <label class="wo-field"><span class="wo-field__label">Minutes</span>
            <input ref={kind === 'other' ? undefined : first} inputMode="numeric" value={minutes} onInput={(e) => setMinutes((e.target as HTMLInputElement).value)} />
          </label>
          {kind === 'run' && (
            <label class="wo-field"><span class="wo-field__label">Km</span>
              <input inputMode="decimal" value={km} onInput={(e) => setKm((e.target as HTMLInputElement).value)} />
            </label>
          )}
        </div>
        <div class="wo-field"><span class="wo-field__label">Day</span>
          <DatePicker label="Day" value={parts} onChange={setParts} years={yearRange(thisYear - 1, thisYear)} />
        </div>
        {error && <p class="alert" role="alert">{error}</p>}
        <div class={edit ? 'wo-sheet-acts' : 'wo'}>
          <button type="submit" class="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          {edit && <button type="button" class="wo-danger" onClick={remove}>{confirmDelete ? 'Tap again to delete' : 'Delete'}</button>}
        </div>
      </form>
      </div>
    </div>
  )
}
