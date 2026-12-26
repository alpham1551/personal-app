import { hobbyDay, type HobbyDef, type Part } from './hobbies'
import { bucharestTime } from './measure'

/** The built-in checks stored as columns (F3, 20.12). `recharge` is Hobbies since 26.12. Items the user adds get a uuid as id. */
export type BuiltinId = 'shower' | 'meditation' | 'sunlight' | 'parents' | 'friend' | 'recharge'
/** Any check ticked by hand: a built-in one or one the user added. */
export type CheckId = string
/** The built-in columns of a stored day: the 6 hand checks plus the old Movement tick (days before F3). */
export type StoredId = BuiltinId | 'movement'
/** What a day stores: the built-in columns, plus one key per added item that has a tick saved. */
export type DayChecks = Record<StoredId, boolean> & Record<string, boolean>
/** What Life energy shows: hand checks plus Workout and Hobbies, which tick themselves. */
export type EnergyId = string
export type CheckStatus = 'done' | 'late' | 'soon' | 'calm'
/** `rest` = Workout left out of the quota (a workout 1 or 2 days ago). */
export type EnergyState = CheckStatus | 'rest'
/** How a day went. `open` = today, not over 50% yet: still in progress, so not judged. */
export type Zone = 'good' | 'warn' | 'late' | 'open'

/** The day F3 went live. Earlier days are judged on the checks that existed then (Movement ticked by hand, no Shower or Meditation). */
export const F3_LIVE = '2026-12-20'
/** With no workout ever logged, the 2-day count starts here. */
export const WORKOUT_COUNT_START = '2026-12-19'
/** Last workout this many days ago or fewer: Workout is not needed today. */
export const REST_DAYS = 2

/** What ticks an automatic item: a logged workout, or the day's hobbies. */
export type AutoKind = 'workout' | 'hobbies'

/**
 * One Life energy item as the user set it up. `from` / `until` (yyyy-mm-dd, `until` not included) say on which
 * days it counts: an added item from the day it was added, a removed one up to the day it was removed.
 */
export type EnergyDef = { id: string; title: string; label: string; icon: string; deadline: string; auto: AutoKind | false; from: string | null; until: string | null; /** the hobbies behind the Hobbies item */ hobbies?: HobbyDef[] }

// Neutral built-in items. Titles, icons and times are changed per user in energy_item (see mergeItems).
export const DEFAULT_ITEMS: EnergyDef[] = [
  { id: 'shower', title: 'Shower', label: 'Shower', icon: 'drop', deadline: '12:00', auto: false, from: F3_LIVE, until: null },
  { id: 'meditation', title: 'Meditation', label: 'Meditate', icon: 'lotus', deadline: '12:00', auto: false, from: F3_LIVE, until: null },
  { id: 'sunlight', title: 'Sunlight', label: 'Sunlight', icon: 'sun', deadline: '12:00', auto: false, from: null, until: null },
  { id: 'parents', title: 'Call family', label: 'Parents', icon: 'phone', deadline: '12:00', auto: false, from: null, until: null },
  { id: 'friend', title: 'Talk to a friend', label: 'Friend', icon: 'chat', deadline: '12:00', auto: false, from: null, until: null },
  { id: 'recharge', title: 'Hobbies', label: 'Hobbies', icon: 'sparkle', deadline: '12:00', auto: 'hobbies', from: null, until: null },
  { id: 'workout', title: 'Workout', label: 'Workout', icon: 'dumbbell', deadline: '12:00', auto: 'workout', from: null, until: null },
]
const BUILTIN_IDS: BuiltinId[] = ['shower', 'meditation', 'sunlight', 'parents', 'friend', 'recharge']
/** Movement's deadline before F3. */
const OLD_MOVEMENT_DEADLINE = '20:00'

export const STORED: StoredId[] = ['movement', ...BUILTIN_IDS]
export const EMPTY_DAY: DayChecks = { movement: false, shower: false, meditation: false, sunlight: false, parents: false, friend: false, recharge: false }

/** Items that count on a day, earliest deadline first; same time keeps the built-in order. */
export function itemsOn(defs: EnergyDef[], dayIso: string): EnergyDef[] {
  return defs
    .map((d, n) => ({ d, n }))
    .filter(({ d }) => (!d.from || dayIso >= d.from) && (!d.until || dayIso < d.until))
    .sort((a, b) => a.d.deadline.localeCompare(b.d.deadline) || a.n - b.n)
    .map(({ d }) => d)
}

/** Every item, removed ones too (History can still show them), in time order. */
export function allItems(defs: EnergyDef[]): EnergyDef[] {
  return defs.map((d, n) => ({ d, n })).sort((a, b) => a.d.deadline.localeCompare(b.d.deadline) || a.n - b.n).map(({ d }) => d)
}

/** A day is judged by the share done: 80% or more blue (26.12; was over 90%), over 50% yellow, the rest red once the day is over. */
export function zoneOf(share: number, finished: boolean): Zone {
  if (share >= 0.8) return 'good'
  if (share > 0.5) return 'warn'
  return finished ? 'late' : 'open'
}

const SOON_MS = 120 * 60_000
const DAY_MS = 86_400_000
const toUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }

export function timedStatus(done: boolean, dayIso: string, deadline: string, now: Date): CheckStatus {
  if (done) return 'done'
  const left = bucharestTime(dayIso, deadline).getTime() - now.getTime()
  if (left < 0) return 'late'
  return left <= SOON_MS ? 'soon' : 'calm'
}

/** Days from the last workout on or before `dayIso` (0 = one is logged that day). None ever: counted from 19.12.2026. */
export function daysSinceWorkout(dayIso: string, workoutDays: Set<string>): number {
  let last = WORKOUT_COUNT_START
  for (const d of workoutDays) if (d <= dayIso && d > last) last = d
  if (workoutDays.has(dayIso)) return 0
  return Math.max(0, Math.round((toUtc(dayIso) - toUtc(last)) / DAY_MS))
}

export type EnergyItem = { id: EnergyId; title: string; label: string; icon: string; deadline: string; state: EnergyState; auto: AutoKind | false; /** how much of it is done; only Hobbies can be half */ part: Part; /** Hobbies: practised, of how many */ count?: { done: number; of: number } }
export type EnergyDay = { items: EnergyItem[]; share: number; zone: Zone; since: number }

/** Hobbies on a day. A day ticked by hand (before the Hobbies section existed) stays done. */
export function hobbiesPart(d: EnergyDef, day: DayChecks, dayIso: string): { part: Part; count: { done: number; of: number } } {
  const { done, of, part } = hobbyDay(day, dayIso, d.hobbies ?? [])
  return { part: day[d.id] === true ? 1 : part, count: { done, of } }
}

/**
 * Life energy for one day: the items that count that day (`defs`, default = the built-in 7), in time order.
 * Hand checks are done when ticked. Workout is done when a workout is logged that day; left out after a
 * workout 1–2 days ago; open, late after its time, from the 3rd day. Before F3: the stored Movement tick
 * (or a logged workout) counts as Workout done, due 20:00. Hobbies is done when every hobby was practised that
 * day; half done (at least 40% of them) counts as half an item and stays open.
 */
export function energyDay(day: DayChecks, dayIso: string, now: Date, workoutDays: Set<string>, defs: EnergyDef[] = DEFAULT_ITEMS): EnergyDay {
  const since = daysSinceWorkout(dayIso, workoutDays)
  const old = dayIso < F3_LIVE
  const worked = workoutDays.has(dayIso)
  const items: EnergyItem[] = itemsOn(defs, dayIso).map((def) => {
    const { from: _f, until: _u, hobbies: _h, ...d } = def
    if (d.auto === 'hobbies') {
      const h = hobbiesPart(def, day, dayIso)
      return { ...d, ...h, state: timedStatus(h.part === 1, dayIso, d.deadline, now) }
    }
    if (!d.auto) return { ...d, part: day[d.id] === true ? 1 : 0, state: timedStatus(day[d.id] === true, dayIso, d.deadline, now) }
    const deadline = old ? OLD_MOVEMENT_DEADLINE : d.deadline
    const state: EnergyState = old
      ? timedStatus(day.movement || worked, dayIso, deadline, now)
      : worked ? 'done' : since <= REST_DAYS ? 'rest' : timedStatus(false, dayIso, deadline, now)
    return { ...d, deadline, state, part: state === 'done' ? 1 : 0 }
  })
  const counted = items.filter((i) => i.state !== 'rest')
  const done = counted.reduce((sum, i) => sum + i.part, 0)
  const share = counted.length ? done / counted.length : 0
  return { items, share, zone: zoneOf(share, false), since }
}

/** A finished day as seen at its last second. */
export function pastEnergy(day: DayChecks, dayIso: string, workoutDays: Set<string>, defs: EnergyDef[] = DEFAULT_ITEMS): EnergyDay {
  const e = energyDay(day, dayIso, new Date(bucharestTime(dayIso, '23:59').getTime() + 59_000), workoutDays, defs)
  // Nothing counted that day (all removed, or only a rest day): nothing to judge.
  return e.items.some((i) => i.state !== 'rest') ? { ...e, zone: zoneOf(e.share, true) } : e
}

/** One saved row of energy_item: a change to a built-in item (its id) or an item the user added (a uuid). */
export type ItemRow = { id: string; title: string; label: string; icon: string; deadline: string; added_on: string; removed_on: string | null }

/** The built-in 7 with the user's changes on top, then added items (oldest first). Workout can never be removed. */
export function mergeItems(rows: ItemRow[]): EnergyDef[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const builtins = DEFAULT_ITEMS.map((d) => {
    const r = byId.get(d.id)
    if (!r) return d
    return { ...d, title: r.title, label: r.label, icon: r.icon, deadline: r.deadline, until: d.auto === 'workout' ? null : r.removed_on }
  })
  const added = rows
    .filter((r) => !DEFAULT_ITEMS.some((d) => d.id === r.id))
    .sort((a, b) => a.added_on.localeCompare(b.added_on) || a.id.localeCompare(b.id))
    .map((r): EnergyDef => ({ id: r.id, title: r.title, label: r.label, icon: r.icon, deadline: r.deadline, auto: false, from: r.added_on, until: r.removed_on }))
  return [...builtins, ...added]
}

/** The items with the user's hobbies put behind the Hobbies item. */
export const withHobbies = (defs: EnergyDef[], hobbies: HobbyDef[]): EnergyDef[] =>
  defs.map((d) => (d.auto === 'hobbies' ? { ...d, hobbies } : d))
