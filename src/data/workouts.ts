import { supabase } from './supabase'
import { createOutbox, createWriteGuard, isNetworkError, isRefusal, messageOf } from './outbox'

/** Fired on window after any routine or workout save, so open screens repaint from the device copy. */
export const WORKOUTS_CHANGED = 'workouts:changed'
const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(WORKOUTS_CHANGED)) }

export type RoutineExercise = { name: string; sets: number }
export type Routine = { id: string; name: string; notes: string; exercises: RoutineExercise[]; position: number; archived: boolean; queued?: true }

export type SetLog = { kg: number | null; reps: number | null; note: string; done: boolean }
export type ExerciseLog = { name: string; sets: SetLog[] }
export type WorkoutKind = 'routine' | 'run' | 'box' | 'yoga' | 'other'
export type Workout = {
  id: string
  day: string
  kind: WorkoutKind
  routine_id: string | null
  name: string
  started_at: string | null
  ended_at: string | null
  body_kg: number | null
  notes: string
  minutes: number | null
  km: number | null
  /** Recorded runs only: time without the pauses. Typed runs have minutes. */
  seconds?: number | null
  exercises: ExerciseLog[]
  finished: boolean
  queued?: true
}

type Op =
  | { t: 'routine'; routine: Routine }
  | { t: 'workout'; op: 'upsert'; workout: Workout }
  | { t: 'workout'; op: 'delete'; id: string }

const ROUTINES = 'cache:routines'
const WORKOUTS = 'cache:workouts'
/** How far back the workouts list reads (history, progress, last values). */
export const HISTORY_DAYS = 120
const R_COLS = 'id,name,notes,exercises,position,archived'
const W_COLS = 'id,day,kind,routine_id,name,started_at,ended_at,body_kg,notes,minutes,km,seconds,exercises,finished'

const rRow = (r: Routine) => ({ id: r.id, name: r.name, notes: r.notes, exercises: r.exercises, position: r.position, archived: r.archived })
const wRow = (w: Workout) => ({
  id: w.id, day: w.day, kind: w.kind, routine_id: w.routine_id, name: w.name, started_at: w.started_at, ended_at: w.ended_at,
  body_kg: w.body_kg, notes: w.notes, minutes: w.minutes, km: w.km, seconds: w.seconds ?? null, exercises: w.exercises, finished: w.finished,
})
const key = (o: Op) => (o.t === 'routine' ? `r:${o.routine.id}` : `w:${o.op === 'upsert' ? o.workout.id : o.id}`)

async function send(o: Op): Promise<void> {
  const { error } = o.t === 'routine'
    ? await supabase.from('routine').upsert(rRow(o.routine), { onConflict: 'id' })
    : o.op === 'upsert'
      ? await supabase.from('workout').upsert(wRow(o.workout), { onConflict: 'id' })
      : await supabase.from('workout').delete().eq('id', o.id)
  if (error) throw error
}

function read<T>(k: string): T[] | null {
  try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return Array.isArray(v) ? v : null } catch { return null }
}
function write(k: string, v: unknown[]) {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage full */ }
}

/** A save the server has accepted goes into the copy on this device. */
function applySaved(o: Op) {
  if (o.t === 'routine') {
    const list = read<Routine>(ROUTINES)
    if (list) write(ROUTINES, [...list.filter((r) => r.id !== o.routine.id), rRow(o.routine)])
    return
  }
  const list = read<Workout>(WORKOUTS)
  if (!list) return
  const id = o.op === 'upsert' ? o.workout.id : o.id
  const rest = list.filter((w) => w.id !== id)
  write(WORKOUTS, o.op === 'upsert' ? [...rest, wRow(o.workout)] : rest)
}

const guard = createWriteGuard<Op>()
const deliver = (o: Op) => guard.track(key(o), o, async () => { await send(o); applySaved(o) })
/** Per id: the newest save not sent yet, and the send in progress. Saves of one id go out one at a time, newest last. */
const waiting = new Map<string, Op>()
const runs = new Map<string, Promise<'saved' | 'queued'>>()

/**
 * How the queue sends: after any save of the same id that is on its way, and only what the queue holds for
 * that id when its turn comes. If a newer save is waiting, that one replaces the queued one, so nothing is sent.
 */
function sendQueued(o: Op): Promise<void> {
  const k = key(o)
  const prev = runs.get(k)
  const run = (async () => {
    if (prev) await prev.catch(() => 'saved' as const)
    const cur = outbox.items()[k]
    if (cur && !waiting.has(k)) await deliver(cur)
    return 'saved' as const
  })()
  runs.set(k, run)
  void run.finally(() => { if (runs.get(k) === run) runs.delete(k) }).catch(() => {})
  return run.then(() => undefined)
}
const outbox = createOutbox<Op>('outbox:workouts', sendQueued, isNetworkError)

/** Queued saves first (oldest first), then the ones on their way: the newest state of each id wins. */
function pending(): { op: Op; queued: boolean }[] {
  return [
    ...Object.values(outbox.items()).map((op) => ({ op, queued: true })),
    ...guard.flying().map((op) => ({ op, queued: false })),
    ...[...waiting.values()].map((op) => ({ op, queued: false })),
  ]
}

const byPosition = (a: Routine, b: Routine) => a.position - b.position || a.name.localeCompare(b.name)
const newestFirst = (a: Workout, b: Workout) => b.day.localeCompare(a.day) || (b.started_at ?? '').localeCompare(a.started_at ?? '')

function withQueueR(list: Routine[]): Routine[] {
  const m = new Map(list.map((r) => [r.id, r]))
  for (const { op, queued } of pending()) if (op.t === 'routine') m.set(op.routine.id, queued ? { ...rRow(op.routine), queued: true } : rRow(op.routine))
  return [...m.values()].filter((r) => !r.archived).sort(byPosition)
}
function withQueueW(list: Workout[]): Workout[] {
  const m = new Map(list.map((w) => [w.id, w]))
  for (const { op, queued } of pending()) {
    if (op.t !== 'workout') continue
    if (op.op === 'delete') m.delete(op.id)
    else m.set(op.workout.id, queued ? { ...wRow(op.workout), queued: true } : wRow(op.workout))
  }
  return [...m.values()].sort(newestFirst)
}

const num = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
const toRoutine = (r: any): Routine => ({
  id: r.id, name: r.name, notes: r.notes ?? '', position: Number(r.position) || 0, archived: !!r.archived,
  exercises: Array.isArray(r.exercises) ? r.exercises.map((e: any) => ({ name: String(e?.name ?? ''), sets: Math.max(1, Number(e?.sets) || 1) })) : [],
})
const toWorkout = (r: any): Workout => ({
  id: r.id, day: r.day, kind: r.kind, routine_id: r.routine_id ?? null, name: r.name, started_at: r.started_at ?? null, ended_at: r.ended_at ?? null,
  body_kg: num(r.body_kg), notes: r.notes ?? '', minutes: num(r.minutes), km: num(r.km), seconds: num(r.seconds), finished: !!r.finished,
  exercises: Array.isArray(r.exercises) ? r.exercises.map((e: any) => ({
    name: String(e?.name ?? ''),
    sets: Array.isArray(e?.sets) ? e.sets.map((s: any) => ({ kg: num(s?.kg), reps: num(s?.reps), note: String(s?.note ?? ''), done: !!s?.done })) : [],
  })) : [],
})

/** Routines as this device knows them (not archived, in order). Null before the first load here. */
export function peekRoutines(): Routine[] | null {
  const saved = read<Routine>(ROUTINES)
  return saved && withQueueR(saved)
}

export async function listRoutines(): Promise<Routine[]> {
  try {
    const rows = await guard.fresh(async () => {
      const { data, error } = await supabase.from('routine').select(R_COLS).order('position', { ascending: true })
      if (error) throw error
      return ((data ?? []) as any[]).map(toRoutine)
    }, () => read(ROUTINES) !== null)
    if (rows) write(ROUTINES, rows)
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
  }
  return withQueueR(read<Routine>(ROUTINES) ?? [])
}

/** Workouts of the last HISTORY_DAYS days as this device knows them, newest first. Null before the first load here. */
export function peekWorkouts(): Workout[] | null {
  const saved = read<Workout>(WORKOUTS)
  return saved && withQueueW(saved)
}

const DAY_MS = 86_400_000
function fromDay(today: string): string {
  const [y, m, d] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) - HISTORY_DAYS * DAY_MS).toISOString().slice(0, 10)
}

export async function listWorkouts(today: string): Promise<Workout[]> {
  try {
    const rows = await guard.fresh(async () => {
      const { data, error } = await supabase.from('workout').select(W_COLS).gte('day', fromDay(today)).order('day', { ascending: false })
      if (error) throw error
      return ((data ?? []) as any[]).map(toWorkout)
    }, () => read(WORKOUTS) !== null)
    if (rows) write(WORKOUTS, rows)
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
  }
  return withQueueW(read<Workout>(WORKOUTS) ?? [])
}

/**
 * Workouts between two days (inclusive), for the History grid (F4): the server's rows with unsent
 * saves on top. With no connection: what this device holds for those days.
 */
export async function listWorkoutsBetween(from: string, to: string): Promise<Workout[]> {
  let rows: Workout[]
  try {
    const { data, error } = await supabase.from('workout').select(W_COLS).gte('day', from).lte('day', to).order('day', { ascending: false })
    if (error) throw error
    rows = ((data ?? []) as any[]).map(toWorkout)
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    rows = read<Workout>(WORKOUTS) ?? []
  }
  return withQueueW(rows).filter((w) => w.day >= from && w.day <= to)
}

async function sendOne(o: Op): Promise<'saved' | 'queued'> {
  const k = key(o)
  const queue = () => { outbox.put(k, o); changed(); return 'queued' as const }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  try {
    await deliver(o)
  } catch (e) {
    // No signal, a server fault or an expired sign-in: keep it for later. Only a definite refusal is reported.
    if (isNetworkError(e) || !isRefusal(e)) return queue()
    changed()
    throw new Error(messageOf(e))
  }
  outbox.remove(k)
  changed()
  return 'saved'
}

/**
 * Shows the save at once, then sends it. While an earlier save of the same id is on its way, this one
 * waits; saves that pile up meanwhile collapse into the newest, so the server never ends on an older one.
 */
function saveOp(o: Op): Promise<'saved' | 'queued'> {
  const k = key(o)
  waiting.set(k, o)
  changed()
  const prev = runs.get(k)
  const run = (async () => {
    let before: 'saved' | 'queued' = 'saved'
    if (prev) before = await prev.catch(() => 'saved' as const)
    const next = waiting.get(k)
    if (!next) return before // an earlier run already sent this one
    waiting.delete(k)
    return sendOne(next)
  })()
  runs.set(k, run)
  void run.finally(() => { if (runs.get(k) === run) runs.delete(k) }).catch(() => {})
  return run
}

export const saveRoutine = (r: Routine) => saveOp({ t: 'routine', routine: rRow(r) as Routine })
export const saveWorkout = (w: Workout) => saveOp({ t: 'workout', op: 'upsert', workout: wRow(w) as Workout })
export const deleteWorkout = (id: string) => saveOp({ t: 'workout', op: 'delete', id })

export function flushWorkouts(): Promise<number> {
  return outbox.flush().then((n) => { if (n) changed(); return n })
}
export const workoutsPending = () => outbox.size() > 0
