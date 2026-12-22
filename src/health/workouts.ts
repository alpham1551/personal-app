import type { ExerciseLog, Routine, SetLog, Workout, WorkoutKind } from '../data/workouts'
import { DEFAULTS, type Settings } from '../data/settings'

/** The weekly target (days with at least one finished workout, Monday–Sunday): the setting, else the neutral default. */
export const weekTarget = (s: Pick<Settings, 'workouts_per_week'>): number => s.workouts_per_week ?? DEFAULTS.workouts_per_week

export const ACTIVITIES: { kind: Exclude<WorkoutKind, 'routine'>; label: string }[] = [
  { kind: 'run', label: 'Run' },
  { kind: 'box', label: 'Shadowboxing' },
  { kind: 'yoga', label: 'Yoga' },
  { kind: 'other', label: 'Other' },
]
export const activityLabel = (k: WorkoutKind) => ACTIVITIES.find((a) => a.kind === k)?.label ?? 'Workout'

const DAY_MS = 86_400_000
const toUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10)
export const addDaysIso = (iso: string, n: number) => toIso(toUtc(iso) + n * DAY_MS)

/** The 7 days (yyyy-mm-dd) of the Monday–Sunday week that holds `day`. */
export function weekDays(day: string): string[] {
  const wd = (new Date(toUtc(day)).getUTCDay() + 6) % 7 // Monday = 0
  return Array.from({ length: 7 }, (_, i) => addDaysIso(day, i - wd))
}

/** Days with at least one finished workout. */
export function workoutDays(workouts: Workout[]): Set<string> {
  return new Set(workouts.filter((w) => w.finished).map((w) => w.day))
}

export type WeekState = { days: { day: string; label: string; state: 'done' | 'today' | 'past' | 'future' }[]; count: number; toGo: number; daysLeft: number }

const LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/** This week's strip and count against `target`. Days left counts today when today has no workout yet. */
export function weekState(workouts: Workout[], today: string, target: number = DEFAULTS.workouts_per_week): WeekState {
  const done = workoutDays(workouts)
  const days = weekDays(today).map((day, i) => ({
    day, label: LABELS[i],
    state: done.has(day) ? 'done' as const : day === today ? 'today' as const : day < today ? 'past' as const : 'future' as const,
  }))
  const count = days.filter((d) => d.state === 'done').length
  const daysLeft = days.filter((d) => d.state === 'today' || d.state === 'future').length
  return { days, count, toGo: Math.max(0, target - count), daysLeft }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The done sets of the most recent finished workout that has this exercise (other than `skipId`); null if none. */
export function lastSets(workouts: Workout[], exercise: string, skipId?: string): SetLog[] | null {
  for (const w of [...workouts].sort((a, b) => b.day.localeCompare(a.day) || (b.started_at ?? '').localeCompare(a.started_at ?? ''))) {
    if (!w.finished || w.id === skipId) continue
    const ex = w.exercises.find((e) => sameName(e.name, exercise))
    const done = ex?.sets.filter((s) => s.done && s.reps != null)
    if (done && done.length) return done
  }
  return null
}

/** Reps only (20.12): "10 · 10 · 9", or "" for no history. */
export function setsText(sets: SetLog[] | null): string {
  if (!sets || !sets.length) return ''
  return sets.map((s) => (s.reps == null ? '–' : String(s.reps))).join(' · ')
}

export const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''))

/** Every exercise name in the routines and the loaded workouts, routines' order first, no repeats. */
export function exerciseNames(routines: Routine[], workouts: Workout[]): string[] {
  const out: string[] = []
  const add = (n: string) => { if (n.trim() && !out.some((x) => sameName(x, n))) out.push(n.trim()) }
  routines.forEach((r) => r.exercises.forEach((e) => add(e.name)))
  workouts.forEach((w) => w.exercises.forEach((e) => add(e.name)))
  return out
}

/** Minutes between start and end, or the typed minutes; null when unknown. */
export function minutesOf(w: Workout): number | null {
  if (w.minutes != null) return w.minutes
  if (!w.started_at || !w.ended_at) return null
  const m = Math.round((Date.parse(w.ended_at) - Date.parse(w.started_at)) / 60_000)
  return Number.isFinite(m) && m > 0 ? m : null
}

const doneSets = (exs: ExerciseLog[]) => exs.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)

/** "5.23", "5.2", "5": at most 2 decimals. */
export const fmtKm = (n: number) => String(Math.round(n * 100) / 100)
/** "32:14", or "1:05:09" from an hour up. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600)
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

/** History line: "32:14 · 5.23 km" for a recorded run, "41 min · 18 sets" for a routine, "30 min · 5.2 km" for a run. */
export function workoutLine(w: Workout): string {
  const parts: string[] = []
  const m = minutesOf(w)
  if (w.seconds != null) parts.push(clock(w.seconds))
  else if (m != null) parts.push(`${m} min`)
  if (w.kind === 'routine') parts.push(`${doneSets(w.exercises)} sets`)
  if (w.km != null && w.km > 0) parts.push(`${fmtKm(w.km)} km`)
  return parts.join(' · ')
}

/** "6 exercises · 18 sets · about 40 min · last done Thu 17 Dec"; the minutes and last day only with history. */
export function routineLine(r: Routine, workouts: Workout[], fmtDay: (iso: string) => string): string {
  const sets = r.exercises.reduce((a, e) => a + e.sets, 0)
  const parts = [`${r.exercises.length} exercise${r.exercises.length === 1 ? '' : 's'}`, `${sets} sets`]
  const mine = workouts.filter((w) => w.finished && w.routine_id === r.id)
  const mins = mine.map(minutesOf).filter((m): m is number => m != null)
  if (mins.length) parts.push(`about ${Math.round(mins.reduce((a, b) => a + b, 0) / mins.length)} min`)
  const lastDay = mine.map((w) => w.day).sort().pop()
  if (lastDay) parts.push(`last done ${fmtDay(lastDay)}`)
  return parts.join(' · ')
}

/** A new workout from a routine: one empty set row per planned set. */
/** No body weight with a workout: reps per set only. */
export function startFrom(r: Routine, id: string, day: string, nowIso: string): Workout {
  return {
    id, day, kind: 'routine', routine_id: r.id, name: r.name, started_at: nowIso, ended_at: null, body_kg: null, notes: '',
    minutes: null, km: null, finished: false,
    exercises: r.exercises.map((e) => ({ name: e.name, sets: Array.from({ length: e.sets }, () => ({ kg: null, reps: null, note: '', done: false })) })),
  }
}

/** The unfinished routine workout to resume, newest first; null if none. */
export function openWorkout(workouts: Workout[]): Workout | null {
  return workouts.find((w) => w.kind === 'routine' && !w.finished) ?? null
}

/** A tick on a set with nothing typed copies last time's numbers for that set (or its last set). */
export function tickSet(s: SetLog, hint: SetLog | undefined): SetLog {
  if (s.done) return { ...s, done: false }
  return { ...s, done: true, reps: s.reps ?? (hint?.reps ?? null) }
}
