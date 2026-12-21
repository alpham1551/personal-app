import { useEffect, useRef, useState } from 'preact/hooks'
import { useSaved } from '../../data/useSaved'
import { deleteWorkout, listWorkouts, peekWorkouts, saveWorkout, WORKOUTS_CHANGED, type SetLog, type Workout } from '../../data/workouts'
import { bucharestDate } from '../../health/measure'
import { lastSets, setsText } from '../../health/workouts'
import { Icon } from '../../ui/icons'
import { fmtDay, parseNum } from './workoutFormat'
import './workouts.css'

const TEXT_SAVE_MS = 800

/** 20.12: each set shows reps and a done tick, nothing else. kg and notes saved before stay as they were. */
type SetUI = { reps: string; done: boolean; kg: number | null; note: string }
type Draft = { exercises: { name: string; sets: SetUI[] }[] }

const toDraft = (w: Workout): Draft => ({
  exercises: w.exercises.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ reps: s.reps == null ? '' : String(s.reps), done: s.done, kg: s.kg, note: s.note })) })),
})
const reps = (s: string) => { const n = parseNum(s); return n == null ? null : Math.max(0, Math.min(9999, Math.round(n))) }

function toWorkout(base: Workout, d: Draft, finished: boolean, endIso: string | null): Workout {
  return {
    ...base, ended_at: endIso, finished,
    exercises: d.exercises.map((e) => ({ name: e.name, sets: e.sets.map((s): SetLog => ({ kg: s.kg, reps: reps(s.reps), note: s.note, done: s.done })) })),
  }
}

/** One workout: each exercise's sets as reps + tick. Date and start/end times are saved in the background. No clock, no timer. */
export function SessionLog({ id }: { id: string }) {
  const today = bucharestDate(new Date())
  const wS = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED])
  const [base, setBase] = useState<Workout | null>(null)
  const [d, setD] = useState<Draft | null>(null)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pending = useRef<Workout | null>(null)
  const done = useRef(false) // finished or deleted here: nothing more to save

  useEffect(() => {
    if (base || !wS.data) return
    const w = wS.data.find((x) => x.id === id)
    if (w) { setBase(w); setD(toDraft(w)) }
  }, [wS.data])

  const flush = () => {
    clearTimeout(timer.current)
    const w = pending.current
    pending.current = null
    if (w && !done.current) saveWorkout(w).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); flush() }
  }, [])

  if (!wS.data && !base) return <main class="screen wo"><p class="soon">Loading…</p></main>
  if (!base || !d) {
    return (
      <main class="screen wo">
        <a class="wo-back" href="#/health/workouts">‹ Workouts</a>
        <p class="soon">This workout is not on this device.</p>
      </main>
    )
  }

  const workouts = wS.data ?? []
  const finished = base.finished

  /** Ticks and added sets save at once; typing waits a moment. */
  function update(next: Draft, now = true) {
    if (done.current) return // Finish or Delete is on its way: an edit now would undo it
    setD(next)
    setError('')
    pending.current = toWorkout(base!, next, finished, finished ? base!.ended_at : null)
    clearTimeout(timer.current)
    if (now) flush()
    else timer.current = setTimeout(flush, TEXT_SAVE_MS)
  }
  const setSet = (i: number, k: number, patch: Partial<SetUI>, now = false) => update({
    ...d, exercises: d.exercises.map((e, a) => (a !== i ? e : { ...e, sets: e.sets.map((s, b) => (b === k ? { ...s, ...patch } : s)) })),
  }, now)

  const total = d.exercises.reduce((a, e) => a + e.sets.length, 0)
  const doneCount = d.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)
  const next = d.exercises.find((e) => e.sets.some((s) => !s.done))

  async function finish() {
    if (busy) return
    setBusy(true)
    clearTimeout(timer.current)
    pending.current = null
    const w = toWorkout(base!, d!, true, new Date().toISOString())
    done.current = true
    try {
      await saveWorkout(w)
    } catch (e) {
      done.current = false
      setBusy(false)
      setError(e instanceof Error ? e.message : String(e))
      return
    }
    location.hash = '#/health/workouts'
  }

  async function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    clearTimeout(timer.current)
    pending.current = null
    done.current = true
    try {
      await deleteWorkout(base!.id)
      location.hash = '#/health/workouts'
    } catch (e) {
      done.current = false
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <main class="screen wo">
      <fieldset class="wo-lock" disabled={busy}>
      <div class="wo-top">
        <a class="wo-back" href="#/health/workouts" onClick={flush}>‹ Workouts</a>
        {!finished && <button type="button" class="btn-primary" disabled={busy} onClick={finish}>{busy ? 'Saving…' : 'Finish'}</button>}
      </div>
      <h1 class="screen__title">{finished ? fmtDay(base.day) : 'In a workout'}<span class="screen__cursor">_</span></h1>
      <p class="wo-card__line">{base.name}</p>

      <div class="wo-prog" role="progressbar" aria-label="Sets done" aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneCount}>
        <span class="wo-prog__fill" style={{ width: `${total ? Math.round(doneCount / total * 100) : 0}%` }} />
      </div>
      <div class="wo-prog__text"><span data-testid="sets-done">{doneCount} of {total} sets</span><span>{next ? `Next: ${next.name}` : finished ? '' : 'All done. Tap Finish.'}</span></div>
      {error && <p class="alert" role="alert">{error}</p>}

      {d.exercises.map((e, i) => {
        const last = lastSets(workouts, e.name, base.id)
        const hint = (k: number) => (last ? last[k] ?? last[last.length - 1] : undefined)
        const dn = e.sets.filter((s) => s.done).length
        const all = e.sets.length > 0 && dn === e.sets.length
        return (
          <section key={i} class={`wo-log${all ? ' wo-log--all' : ''}`} data-testid="exercise-log">
            <div class="wo-log__head">
              <h2 class="wo-log__name">{e.name}</h2>
              <span class="wo-log__done">{dn} of {e.sets.length}{all ? ' · done' : ''}</span>
            </div>
            <div class="wo-sets">
              <span class="wo-sets__h">SET</span><span class="wo-sets__h">REPS</span><span />
              {e.sets.map((s, k) => {
                const h = hint(k)
                return [
                  <span key={`n${k}`} class="wo-sets__n">{k + 1}</span>,
                  <input key={`r${k}`} aria-label={`${e.name} set ${k + 1} reps`} inputMode="numeric" placeholder={h?.reps != null ? String(h.reps) : ''} value={s.reps}
                    onInput={(ev) => setSet(i, k, { reps: (ev.target as HTMLInputElement).value })} />,
                  <button key={`d${k}`} type="button" class="wo-tick" aria-label={`${e.name} set ${k + 1} done`} aria-pressed={s.done ? 'true' : 'false'}
                    onClick={() => setSet(i, k, s.done ? { done: false } : {
                      done: true,
                      reps: s.reps || (h?.reps != null ? String(h.reps) : ''),
                    }, true)}>
                    <Icon name="check" size={20} color={s.done ? '#FFFFFF' : '#6B737C'} />
                  </button>,
                ]
              })}
            </div>
            <button type="button" class="wo-addset" onClick={() => update({ ...d, exercises: d.exercises.map((x, a) => (a === i ? { ...x, sets: [...x.sets, { reps: '', done: false, kg: null, note: '' }] } : x)) })}>+ Add set</button>
            {last && <p class="wo-last">last time: {setsText(last)}</p>}
          </section>
        )
      })}

      {finished && <a class="btn-primary" href="#/health/workouts" onClick={flush}>Done</a>}
      <button type="button" class="wo-danger" onClick={remove}>{confirmDelete ? 'Tap again to delete this workout' : 'Delete workout'}</button>
      </fieldset>
    </main>
  )
}
