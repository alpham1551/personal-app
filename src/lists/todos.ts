import type { Todo, TodoCategory } from '../data/todos'
import { isPartner, type Friend } from '../friends/friends'
import { ringShare } from './archive'
import { DEFAULTS } from '../data/settings'

// To-do rules (phase 4, D6, D7, D9, D10). Dates are Bucharest yyyy-mm-dd strings.

/** The three to-do lists. 'Partner' is the stored key; what the user sees comes from partnerLabel(settings). */
export const TODO_CATEGORIES = ['Task', 'Partner', 'Recommendation'] as const

/** Button and ring names; the partner list uses the label from settings. */
export const shortNames = (label: string = DEFAULTS.partner_list_label): Record<TodoCategory, string> =>
  ({ Task: 'Tasks', Partner: label, Recommendation: 'Recommendations' })
/** Group headings: the partner list reads "<label> conversations". */
export const groupNames = (label: string = DEFAULTS.partner_list_label): Record<TodoCategory, string> =>
  ({ Task: 'Tasks', Partner: `${label} conversations`, Recommendation: 'Recommendations' })
/** What the picker and the to-do sheet call one item. */
export const kindLabels = (label: string = DEFAULTS.partner_list_label): Record<TodoCategory, string> =>
  ({ Task: 'Task', Partner: `${label} conversations`, Recommendation: 'Recommendation' })

/** The neutral names (no label set). Screens should prefer the functions above with partnerLabel(settings). */
export const SHORT = shortNames()
export const GROUP_NAME = groupNames()
export const KIND_LABEL = kindLabels()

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

export type TodoStatus = 'done' | 'late' | 'soon' | 'calm'

/** Only tasks carry a date: an old Partner / Recommendation row that still has one is treated as undated. */
export const dueOf = (t: Todo): string | null => (t.category === 'Task' ? t.due : null)

/** late = open and due before today; soon = open and due today..today+3; else calm. */
export function todoStatus(t: Todo, today: string): TodoStatus {
  if (t.done) return 'done'
  const due = dueOf(t)
  if (!due) return 'calm'
  const n = daysBetween(today, due)
  if (n < 0) return 'late'
  return n <= 3 ? 'soon' : 'calm'
}

export function dueChip(t: Todo, today: string): string {
  if (t.done) return 'Done'
  const due = dueOf(t)
  if (!due) return ''
  const n = daysBetween(today, due)
  if (n < 0) return `${-n}d late`
  return n === 0 ? 'Today' : `in ${n}d`
}

/** Dated soonest first, undated after; then newest first. */
function order(a: Todo, b: Todo): number {
  const da = dueOf(a), db = dueOf(b)
  if (da !== db) {
    if (!da) return 1
    if (!db) return -1
    return da < db ? -1 : 1
  }
  return b.created_at.localeCompare(a.created_at)
}

export type TodoGroup = { name: string; count: string; items: Todo[] }

/** Open to-dos only: a ticked one leaves the list at once and waits in the archive. `label` names the partner list. */
export function groups(todos: Todo[], filter: TodoCategory | 'all', label: string = DEFAULTS.partner_list_label): TodoGroup[] {
  const names = groupNames(label)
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

/** Open tasks due on or before today + 7 (late included), late first then by date (D9, D10). */
export function dueWithin7(todos: Todo[], today: string): Todo[] {
  const last = addDays(today, 7)
  return todos.filter((t) => t.category === 'Task' && !t.done && t.due && t.due <= last).sort(order)
}

/** Every open task with a deadline, however far away: late first, then soonest first (Today's cards, 21.12). */
export function withDeadline(todos: Todo[]): Todo[] {
  return todos.filter((t) => !t.done && dueOf(t)).sort(order)
}

/** The one friend whose circle is "Partner" (any case, review 20.12), or null when there is none or more than one (20.12). */
export function partnerId(friends: Pick<Friend, 'id' | 'circle'>[]): string | null {
  const xs = friends.filter((f) => isPartner(f.circle))
  return xs.length === 1 ? xs[0].id : null
}

/** A partner-list to-do with no friend links to the partner; anything else is left as it is. */
export function withPartner(t: Todo, friends: Pick<Friend, 'id' | 'circle'>[]): Todo {
  if (t.category !== 'Partner' || t.friend_id) return t
  const id = partnerId(friends)
  return id ? { ...t, friend_id: id } : t
}
