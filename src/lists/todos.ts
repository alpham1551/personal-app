import type { Todo, TodoCategory } from '../data/todos'
import { ringShare } from './archive'

// To-do rules (phase 4, D6, D7, D9, D10). Dates are Bucharest yyyy-mm-dd strings.

/** The two to-do lists. */
export const TODO_CATEGORIES = ['Task', 'Recommendation'] as const

/** Button and ring names. */
export const SHORT: Record<TodoCategory, string> = { Task: 'Tasks', Recommendation: 'Recommendations' }
/** Group headings. */
export const GROUP_NAME: Record<TodoCategory, string> = { Task: 'Tasks', Recommendation: 'Recommendations' }
/** What the picker and the to-do sheet call one item. */
export const KIND_LABEL: Record<TodoCategory, string> = { Task: 'Task', Recommendation: 'Recommendation' }

const DAY_MS = 86_400_000
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const toUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10)

export const addDays = (iso: string, n: number) => toIso(toUtc(iso) + n * DAY_MS)
/** Whole days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS)

/** "Mon 21" */
export function shortDay(iso: string): string {
  const d = new Date(toUtc(iso))
  return `${WD[d.getUTCDay()]} ${d.getUTCDate()}`
}
/** "Mon 21 Dec 2026": day, month, year (the format for every full date). */
export function longDay(iso: string): string {
  return `${shortDay(iso)} ${MON[new Date(toUtc(iso)).getUTCMonth()]} ${iso.slice(0, 4)}`
}

export type TodoStatus = 'done' | 'late' | 'today' | 'later' | 'calm'

/** Colour of an open to-do (27.12): late = red, due today = yellow, tomorrow or later = blue, no date = calm (dark). */
export function todoStatus(t: Todo, today: string): TodoStatus {
  if (t.done) return 'done'
  const due = t.due
  if (!due) return 'calm'
  const n = daysBetween(today, due)
  if (n < 0) return 'late'
  return n === 0 ? 'today' : 'later'
}

export function dueChip(t: Todo, today: string): string {
  if (t.done) return 'Done'
  const due = t.due
  if (!due) return ''
  const n = daysBetween(today, due)
  if (n < 0) return `${-n}d late`
  return n === 0 ? 'Today' : `in ${n}d`
}

/** Dated soonest first, undated after; then newest first. */
function order(a: Todo, b: Todo): number {
  const da = a.due, db = b.due
  if (da !== db) {
    if (!da) return 1
    if (!db) return -1
    return da < db ? -1 : 1
  }
  return b.created_at.localeCompare(a.created_at)
}

export type TodoGroup = { name: string; count: string; items: Todo[] }

/** Open to-dos only: a ticked one leaves the list at once and waits in the archive. `names` are the headings. */
export function groups(todos: Todo[], filter: TodoCategory | 'all', names: Record<TodoCategory, string> = GROUP_NAME): TodoGroup[] {
  const out: TodoGroup[] = []
  for (const c of TODO_CATEGORIES) {
    if (filter !== 'all' && filter !== c) continue
    const items = todos.filter((t) => t.category === c && !t.done).sort(order)
    if (!items.length) continue
    out.push({ name: names[c], count: c === 'Task' ? 'soonest first' : `${items.length} to go`, items })
  }
  return out
}

/** Per category: items left and the ring (20.12 rule A, ringShare: full only at 0 left). */
export function categoryRings(todos: Todo[]): { category: TodoCategory; left: number; share: number }[] {
  return TODO_CATEGORIES.map((category) => {
    const left = todos.filter((t) => t.category === category && !t.done).length
    return { category, left, share: ringShare(left) }
  })
}

/** Open to-dos of any list (27.12, was: tasks only) due on or before today + 7 (late included), late first then by date (D9, D10). */
export function dueWithin7(todos: Todo[], today: string): Todo[] {
  const last = addDays(today, 7)
  return todos.filter((t) => !t.done && t.due && t.due <= last).sort(order)
}

/** Every open to-do with a date, however far away: late first, then soonest first (Today's cards, 21.12). */
export function withDeadline(todos: Todo[]): Todo[] {
  return todos.filter((t) => !t.done && t.due).sort(order)
}
