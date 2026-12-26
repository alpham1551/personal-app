import { useRef, useState } from 'preact/hooks'
import { useSaved } from '../../data/useSaved'
import { deleteWorkout, listRoutines, listWorkouts, listWorkoutsBetween, peekRoutines, peekWorkouts, saveWorkout, WORKOUTS_CHANGED, type Routine, type Workout, type WorkoutKind } from '../../data/workouts'
import { bucharestDate } from '../../health/measure'
import { ACTIVITIES, activityLabel, exerciseNames, openWorkout, routineLine, startFrom, weekState, weekTarget, workoutLine } from '../../health/workouts'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { longDate, type CellState } from '../../ui/HistoryChart'
import { HistoryGrid } from '../../ui/HistoryGrid'
import { Icon, type IconName } from '../../ui/icons'
import { SectionLabel } from '../../ui/SectionLabel'
import { SwipeRow } from '../../ui/SwipeRow'
import { useUndo } from '../../ui/useUndo'
import { useNow } from '../../ui/useNow'
import { ActivitySheet } from './ActivitySheet'
import { RunSheet } from './RunSheet'
import { fmtDay, newId } from './workoutFormat'
import './workouts.css'

/** Workouts are logged in the app from 19.12.2026: ◀ stops there, or at an older workout if one exists. */
export const WORKOUT_HISTORY_START = '2026-12-19'
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const whatOf = (w: Workout) => (w.kind === 'routine' || w.kind === 'other' ? w.name : activityLabel(w.kind))

/** Each period the History grid shows, loaded as one range and kept. */
function useRangeWorkouts(): [Workout[], (from: string, to: string) => void] {
  const [byId, setById] = useState<Record<string, Workout>>({})
  const seen = useRef(new Set<string>())
  const load = (from: string, to: string) => {
    const k = `${from}|${to}`
    if (seen.current.has(k)) return
    seen.current.add(k)
    listWorkoutsBetween(from, to).then((ws) => setById((cur) => ({ ...cur, ...Object.fromEntries(ws.map((w) => [w.id, w])) })), () => seen.current.delete(k))
  }
  return [Object.values(byId), load]
}

const ACT_ICON: Record<Exclude<WorkoutKind, 'routine'>, IconName> = { run: 'run', box: 'dumbbell', yoga: 'leaf', other: 'star' }

export function Workouts({ now: nowProp }: { now?: Date } = {}) {
  const now = useNow(nowProp)
  const today = bucharestDate(now)
  const rS = useSaved(peekRoutines, listRoutines, 'routines', [WORKOUTS_CHANGED])
  const wS = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED])
  const [sheet, setSheet] = useState<{ kind: Exclude<WorkoutKind, 'routine'>; edit?: Workout } | null>(null)
  const [runSheet, setRunSheet] = useState(false)
  const [ranged, loadRange] = useRangeWorkouts()
  const [error, setError] = useState('')
  const { data: s0 } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const target = weekTarget(s0 ?? peekSettings())

  const routines = rS.data, workouts = wS.data
  const loadError = rS.error || wS.error
  if (!routines || !workouts) {
    return <div class="wo">{loadError ? <p class="alert" role="alert">{loadError}</p> : <p class="soon">Loading…</p>}</div>
  }

  const week = weekState(workouts, today, target)
  const open = openWorkout(workouts)
  const openDone = open ? open.exercises.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0) : 0
  const openTotal = open ? open.exercises.reduce((a, e) => a + e.sets.length, 0) : 0
  const names = exerciseNames(routines, workouts)
  const history = workouts.filter((w) => w.finished)
  // The device's list (last 120 days, unsent saves included) wins over older range reads.
  const ids = new Set(workouts.map((w) => w.id))
  const all = [...workouts, ...ranged.filter((w) => !ids.has(w.id))].filter((w) => w.finished)
  const onDay = (d: string) => all.filter((w) => w.day === d)
  const filters = [{ value: 'all', label: 'All workouts' }, ...names.map((n) => ({ value: n, label: n }))]
  const hasSet = (w: Workout, ex: string) => w.exercises.some((e) => sameName(e.name, ex) && e.sets.some((x) => x.done))
  const cell = (d: string, f: string): CellState => {
    const ws = onDay(d)
    return (f === 'all' ? ws.length > 0 : ws.some((w) => hasSet(w, f))) ? 'done' : 'miss'
  }
  const detail = (d: string) => {
    const ws = onDay(d)
    return (
      <>
        <span class="hist__dayhead">{longDate(d)}{ws.length ? ` · ${ws.map(whatOf).join(', ')}` : ''}</span>
        <span class="hist__items">
          {ws.length === 0 ? <span class="is-off">No workout</span> : ws.flatMap((w) => w.exercises.length
            ? w.exercises.filter((e) => e.sets.some((x) => x.done)).map((e) => <span key={w.id + e.name}><Icon name="check" size={14} /> {e.name}</span>)
            : [<span key={w.id}>{workoutLine(w) || whatOf(w)}</span>])}
        </span>
      </>
    )
  }

  function start(r: Routine) {
    setError('')
    const w = startFrom(r, newId(), today, new Date().toISOString())
    saveWorkout(w).catch((e) => setError(e instanceof Error ? e.message : String(e)))
    location.hash = `#/health/workouts?session=${w.id}`
  }

  const [offerUndo, undoLine] = useUndo()
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  /** Swipe → Trash on a past workout (F7): deleted at once; Undo saves it back with the same id. */
  function trash(w: Workout) {
    setError('')
    deleteWorkout(w.id).then(() => offerUndo(`${whatOf(w)} · ${fmtDay(w.day)} deleted`, () => {
      const { queued: _q, ...back } = w
      saveWorkout(back).catch(fail)
    }), fail)
  }
  const edit = (w: Workout) => {
    if (w.kind === 'routine') location.hash = `#/health/workouts?session=${w.id}`
    else setSheet({ kind: w.kind as Exclude<WorkoutKind, 'routine'>, edit: w })
  }

  function discard(w: Workout) {
    setError('')
    deleteWorkout(w.id).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }

  const left = week.toGo === 0 ? 'Done for this week' : `${week.toGo} to go, ${week.daysLeft} day${week.daysLeft === 1 ? '' : 's'} left`

  return (
    <div class="wo">
      <div class="wo__week">
        <span class="wo__count" data-testid="week-count">{week.count} of {target} this week</span>
        <span class="wo__left">{left}</span>
      </div>
      <div class="wo__days" data-testid="wo-days">
        {week.days.map((d) => <span key={d.day} class={`wo__day wo__day--${d.state}`} data-state={d.state}>{d.label}</span>)}
      </div>

      {error && <p class="alert" role="alert">{error}</p>}
      {loadError && <p class="alert" role="alert">{loadError}</p>}

      {open && (
        <div class="wo-card wo-card--open" data-testid="resume-card">
          <h3 class="wo-card__name">Resume: {open.name}</h3>
          <p class="wo-card__line">{fmtDay(open.day)} · {openDone} of {openTotal} sets</p>
          <div class="wo-card__acts">
            <a class="btn-primary" href={`#/health/workouts?session=${open.id}`}>Resume</a>
            {openDone === 0 && <button type="button" class="btn-secondary" onClick={() => discard(open)}>Discard</button>}
          </div>
        </div>
      )}

      {routines.map((r) => (
        <div key={r.id} class="wo-card" data-testid="routine-card">
          <h3 class="wo-card__name">{r.name}</h3>
          <p class="wo-card__line">{routineLine(r, workouts, fmtDay)}</p>
          <div class="wo-card__acts">
            <button type="button" class="btn-primary" onClick={() => start(r)}>Start</button>
            <a class="btn-secondary" href={`#/health/workouts?routine=${r.id}`}>Edit</a>
          </div>
        </div>
      ))}
      <a class="wo-new" href="#/health/workouts?routine=new">+ New routine</a>

      <SectionLabel text="Did something else? It counts" />
      <div class="wo-acts">
        {ACTIVITIES.map((a) => (
          <button key={a.kind} type="button" class="wo-act" onClick={() => (a.kind === 'run' ? setRunSheet(true) : setSheet({ kind: a.kind }))}>
            <Icon name={ACT_ICON[a.kind]} size={22} />{a.label === 'Shadowboxing' ? 'Boxing' : a.label}
          </button>
        ))}
      </div>

      <SectionLabel text="History" />
      <HistoryGrid today={today} first={all.reduce((m, w) => (w.day < m ? w.day : m), WORKOUT_HISTORY_START)} filters={filters} cell={cell} detail={detail} onRange={loadRange} />

      <SectionLabel text="Past workouts" />
      {history.length === 0 ? <p class="soon">No workouts yet</p> : (
        <div class="wo-hist" data-testid="wo-history">
          {history.map((w) => {
            const body = (
              <>
                <span class="wo-hist__text">
                  <span class="wo-hist__day">{fmtDay(w.day)}</span>
                  <span class="wo-hist__what">{whatOf(w)}{workoutLine(w) ? ` · ${workoutLine(w)}` : ''}</span>
                </span>
                {w.queued && <span class="wo-hist__chip">not synced yet</span>}
              </>
            )
            return (
              <SwipeRow key={w.id} label={`${whatOf(w)} ${fmtDay(w.day)}`} onEdit={() => edit(w)} onTrash={() => trash(w)}>
                {w.kind === 'routine'
                  ? <a class="wo-hist__row" href={`#/health/workouts?session=${w.id}`}>{body}</a>
                  : <button type="button" class="wo-hist__row" onClick={() => edit(w)}>{body}</button>}
              </SwipeRow>
            )
          })}
        </div>
      )}

      {runSheet && <RunSheet onClose={() => setRunSheet(false)} onLogPast={() => { setRunSheet(false); setSheet({ kind: 'run' }) }} />}
      {sheet && <ActivitySheet kind={sheet.kind} edit={sheet.edit} today={today} onClose={() => setSheet(null)} />}
      {undoLine}
    </div>
  )
}
