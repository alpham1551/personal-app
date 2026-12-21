import { useEffect, useRef, useState } from 'preact/hooks'
import { useSaved } from '../../data/useSaved'
import { listRoutines, listWorkouts, peekRoutines, peekWorkouts, saveRoutine, saveWorkout, WORKOUTS_CHANGED, type Routine } from '../../data/workouts'
import { bucharestDate } from '../../health/measure'
import { exerciseNames, lastSets, setsText, startFrom } from '../../health/workouts'
import { newId } from './workoutFormat'
import './workouts.css'

const TEXT_SAVE_MS = 700

/** Repcount layout: name, notes, exercises with sets − / +, move up or down, remove, add by typing. Saves as you go. */
export function RoutineEditor({ id }: { id: string }) {
  const today = bucharestDate(new Date())
  const rS = useSaved(peekRoutines, listRoutines, 'routines', [WORKOUTS_CHANGED])
  const wS = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED])
  const [draft, setDraft] = useState<Routine | null>(null)
  const [adding, setAdding] = useState('')
  const [error, setError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pendingSave = useRef<Routine | null>(null)

  // The draft starts from the saved routine once, then this screen owns it.
  useEffect(() => {
    if (draft || !rS.data) return
    if (id === 'new') {
      setDraft({ id: newId(), name: '', notes: '', exercises: [], position: Math.max(-1, ...rS.data.map((r) => r.position)) + 1, archived: false })
    } else {
      const r = rS.data.find((x) => x.id === id)
      if (r) setDraft({ ...r, exercises: r.exercises.map((e) => ({ ...e })) })
    }
  }, [rS.data])

  const flush = () => {
    clearTimeout(timer.current)
    const r = pendingSave.current
    pendingSave.current = null
    if (r) saveRoutine(r).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }
  useEffect(() => flush, [])

  /** Text waits a moment; buttons save at once. A routine without a name is not saved yet. */
  function update(next: Routine, now = true) {
    setDraft(next)
    setError('')
    if (!next.name.trim()) { clearTimeout(timer.current); pendingSave.current = null; return }
    // A new routine gets its own link once it is saved, so a reload reopens it (no hashchange, no remount).
    if (id === 'new' && !location.hash.includes(next.id)) history.replaceState(null, '', `#/health/workouts?routine=${next.id}`)
    pendingSave.current = { ...next, name: next.name.trim() }
    clearTimeout(timer.current)
    if (now) flush()
    else timer.current = setTimeout(flush, TEXT_SAVE_MS)
  }

  if (!rS.data) return <main class="screen wo"><p class="soon">Loading…</p></main>
  if (!draft) {
    return (
      <main class="screen wo">
        <a class="wo-back" href="#/health/workouts">‹ Workouts</a>
        <p class="soon">This routine is not on this device.</p>
      </main>
    )
  }

  const workouts = wS.data ?? []
  const r = draft
  const setEx = (i: number, sets: number) => update({ ...r, exercises: r.exercises.map((e, k) => (k === i ? { ...e, sets } : e)) })
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= r.exercises.length) return
    const ex = r.exercises.slice();
    [ex[i], ex[j]] = [ex[j], ex[i]]
    update({ ...r, exercises: ex })
  }
  const add = (name: string) => {
    const n = name.trim().slice(0, 60)
    if (!n) return
    if (r.exercises.some((e) => e.name.toLowerCase() === n.toLowerCase())) { setError(`${n} is already in this routine`); return }
    update({ ...r, exercises: [...r.exercises, { name: n, sets: 3 }] })
    setAdding('')
  }
  const known = exerciseNames(rS.data, workouts).filter((n) => !r.exercises.some((e) => e.name.toLowerCase() === n.toLowerCase()))
  const total = r.exercises.reduce((a, e) => a + e.sets, 0)

  function start() {
    flush()
    const w = startFrom({ ...r, name: r.name.trim() || 'Workout' }, newId(), today, new Date().toISOString())
    saveWorkout(w).catch((e) => setError(e instanceof Error ? e.message : String(e)))
    location.hash = `#/health/workouts?session=${w.id}`
  }

  function removeRoutine() {
    if (!confirmRemove) { setConfirmRemove(true); return }
    clearTimeout(timer.current)
    pendingSave.current = null
    if (!r.name.trim()) { location.hash = '#/health/workouts'; return } // never saved
    saveRoutine({ ...r, name: r.name.trim(), archived: true }).then(
      () => { location.hash = '#/health/workouts' },
      (e) => setError(e instanceof Error ? e.message : String(e)),
    )
  }

  return (
    <main class="screen wo">
      <a class="wo-back" href="#/health/workouts" onClick={flush}>‹ Workouts</a>
      <h1 class="screen__title">Routine<span class="screen__cursor">_</span></h1>
      <label class="wo-field"><span class="wo-field__label">Name</span>
        <input value={r.name} maxLength={80} placeholder="e.g. Full at home workout" onInput={(e) => update({ ...r, name: (e.target as HTMLInputElement).value }, false)} />
      </label>
      <label class="wo-field"><span class="wo-field__label">Notes</span>
        <input value={r.notes} maxLength={500} onInput={(e) => update({ ...r, notes: (e.target as HTMLInputElement).value }, false)} />
      </label>
      {!r.name.trim() && <p class="wo-field"><small>Give it a name to save it.</small></p>}

      <div class="wo-prog__text"><span class="wo-field__label">Exercises</span><span>{r.exercises.length} · {total} sets</span></div>
      <div data-testid="routine-exercises">
        {r.exercises.map((e, i) => {
          const last = setsText(lastSets(workouts, e.name))
          return (
            <div key={e.name} class="wo-ex">
              <span class="wo-ex__n">{i + 1}</span>
              <span class="wo-ex__text">
                <span class="wo-ex__name">{e.name}</span>
                <span class="wo-ex__sub">{last ? `last: ${last}` : 'new: no history yet'}</span>
              </span>
              <span class="wo-ex__sets">
                <button type="button" class="wo-btn" aria-label={`${e.name}: one set less`} disabled={e.sets <= 1} onClick={() => setEx(i, e.sets - 1)}>−</button>
                <output aria-live="polite">{e.sets} sets</output>
                <button type="button" class="wo-btn" aria-label={`${e.name}: one set more`} disabled={e.sets >= 20} onClick={() => setEx(i, e.sets + 1)}>+</button>
              </span>
              <span class="wo-ex__move">
                <button type="button" class="wo-btn" aria-label={`Move ${e.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                <button type="button" class="wo-btn" aria-label={`Move ${e.name} down`} disabled={i === r.exercises.length - 1} onClick={() => move(i, 1)}>▼</button>
                <button type="button" class="wo-btn" aria-label={`Remove ${e.name}`} onClick={() => update({ ...r, exercises: r.exercises.filter((_, k) => k !== i) })}>×</button>
              </span>
            </div>
          )
        })}
      </div>
      <label class="wo-field"><span class="wo-field__label">Add exercise</span>
        <input value={adding} list="wo-known" maxLength={60} placeholder="Type a name, Enter adds 3 sets" enterKeyHint="done"
          onInput={(e) => setAdding((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(adding) } }} />
      </label>
      <datalist id="wo-known">{known.map((n) => <option key={n} value={n} />)}</datalist>
      {error && <p class="alert" role="alert">{error}</p>}
      <button type="button" class="btn-primary" disabled={r.exercises.length === 0} onClick={start}>Start this workout</button>
      {id !== 'new' && <button type="button" class="wo-danger" onClick={removeRoutine}>{confirmRemove ? 'Tap again to remove the routine' : 'Remove routine'}</button>}
    </main>
  )
}
