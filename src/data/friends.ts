import { createCollection } from './collection'
import { deleteTodo, peekTodos, saveTodo } from './todos'
import { supabase } from './supabase'
import {
  birthdayTodoId, birthdaysDue, daysInMonth, DEFAULT_CLOSENESS, displayName, toCloseness, firstName, isIsoDate, specialDatesDue, specialTodoId,
  type Friend, type FriendDetail, type Moment, type SpecialDate,
} from '../friends/friends'

export type { Friend } from '../friends/friends'

/** Fired on window after any friend save. */
export const FRIENDS_CHANGED = 'friends:changed'

const COLUMNS = 'id,name,nickname,birth_day,birth_month,birth_year,bday_task_year,city,circle,closeness,know_from,work,likes,dislikes,gifts,family,address,email,phone,notes,sheet_row,created_at,together_since,details,special_dates,moments'
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null)
const str = (v: unknown): v is string => typeof v === 'string'
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi
const list = (v: unknown): any[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])

// The jsonb lists (20.12), read defensively: anything that is not an array becomes [], malformed entries
// (and days that do not exist: 31 Apr, 30 Feb, 2026-13-45; review 20.12) are dropped.
const toDetails = (v: unknown): FriendDetail[] =>
  list(v).filter((d) => str(d.section) && str(d.label) && str(d.value)).map((d) => ({ section: d.section, label: d.label, value: d.value }))

/** Keys are 4 hex and unique (they are part of the to-do id): a repeated key is dropped. */
function toSpecialDates(v: unknown): SpecialDate[] {
  const seen = new Set<string>()
  const out: SpecialDate[] = []
  for (const d of list(v)) {
    if (!str(d.key) || !/^[0-9a-f]{4}$/.test(d.key) || seen.has(d.key) || !str(d.label) || !d.label.trim()) continue
    const year = int(d.year, 1, 9999) ? d.year : null
    if (!int(d.month, 1, 12) || !int(d.day, 1, daysInMonth(d.month, year))) continue
    seen.add(d.key)
    out.push({ key: d.key, label: d.label, day: d.day, month: d.month, year, task_year: int(d.task_year, 1, 9999) ? d.task_year : null })
  }
  return out
}

const toMoments = (v: unknown): Moment[] =>
  list(v).filter((m) => str(m.key) && /^[0-9a-f]{6}$/.test(m.key) && isIsoDate(m.date) && str(m.what))
    .map((m) => ({ key: m.key, date: m.date, what: m.what, place: txt(m.place) }))

export const toFriend = (r: any): Friend => ({
  id: r.id, name: r.name, nickname: txt(r.nickname),
  birth_day: num(r.birth_day), birth_month: num(r.birth_month), birth_year: num(r.birth_year), bday_task_year: num(r.bday_task_year),
  city: txt(r.city), circle: txt(r.circle), closeness: toCloseness(r.closeness), know_from: txt(r.know_from),
  work: arr(r.work), likes: arr(r.likes), dislikes: arr(r.dislikes), gifts: arr(r.gifts),
  family: txt(r.family), address: txt(r.address), email: txt(r.email), phone: txt(r.phone), notes: txt(r.notes),
  sheet_row: num(r.sheet_row), created_at: r.created_at,
  together_since: isIsoDate(r.together_since) ? r.together_since : null,
  details: toDetails(r.details), special_dates: toSpecialDates(r.special_dates), moments: toMoments(r.moments),
})

const friends = createCollection<Friend>({
  table: 'friend', columns: COLUMNS, name: 'friends', event: FRIENDS_CHANGED,
  toItem: toFriend,
  toRow: (f) => { const { queued: _q, ...row } = f as Friend & { queued?: true }; return row as Friend },
  sort: (a, b) => a.name.localeCompare(b.name, 'ro'),
  orderBy: 'name',
})

export const peekFriends = friends.peek
export const listFriends = friends.list
export const saveFriend = friends.save
export const deleteFriend = friends.remove
export const flushFriends = friends.flush
export const friendsPending = friends.pending

/** Change only some columns of one friend (chips, the birthday mark), keeping edits made elsewhere. */
export const patchFriend = friends.patch

export function newFriend(name: string, now: Date): Friend {
  return {
    id: crypto.randomUUID(), name, nickname: null, birth_day: null, birth_month: null, birth_year: null, bday_task_year: null,
    city: null, circle: null, closeness: DEFAULT_CLOSENESS, know_from: null, work: [], likes: [], dislikes: [], gifts: [],
    family: null, address: null, email: null, phone: null, notes: null, sheet_row: null, created_at: now.toISOString(),
    together_since: null, details: [], special_dates: [], moments: [],
  }
}

let running: Promise<number> | null = null

/** Which of these to-do ids exist, asked of the server (no device-copy fallback) plus unsent ones here. Throws when it cannot tell. */
async function existingTodos(ids: string[]): Promise<Set<string>> {
  const { data, error } = await supabase.from('todo').select('id').in('id', ids)
  if (error) throw error
  return new Set([...((data ?? []) as { id: string }[]).map((t) => t.id), ...(peekTodos() ?? []).filter((t) => t.queued).map((t) => t.id)])
}

async function birthdays(list: Friend[], today: string, now: Date): Promise<number> {
  let made = 0
  try {
    const due = birthdaysDue(list, today)
    if (!due.length) return 0
    const have = await existingTodos(due.map(({ friend, date }) => birthdayTodoId(friend.id, Number(date.slice(0, 4)))))
    for (const { friend, date } of due) {
      try {
        const year = Number(date.slice(0, 4))
        const id = birthdayTodoId(friend.id, year)
        if (!have.has(id)) {
          await saveTodo({
            id, title: `${displayName(friend)}'s birthday`, category: 'Task', due: date,
            done: false, done_at: null, created_at: now.toISOString(), friend_id: friend.id,
          })
          made++
        }
        await friends.patch(friend.id, { bday_task_year: year })
      } catch (e) {
        console.error(`birthdays ${friend.id}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  } catch (e) {
    console.error(`birthdays: ${e instanceof Error ? e.message : String(e)}`)
  }
  return made
}

/**
 * Special dates, same rules as birthdays (20.12): a Task "<label> · <first name>" due that day. The mark
 * is the whole special_dates list, so it is worked out inside the friends save queue from the latest copy
 * here, after any profile save still on its way (review 20.12). A date that was moved or removed meanwhile
 * is not marked, and the to-do just made for its old day is taken back (the move already removed the open
 * ones); the next run makes the right one. A friend removed meanwhile keeps the to-do (Undo brings them back).
 */
async function specialDates(list: Friend[], today: string, now: Date): Promise<number> {
  let made = 0
  try {
    const due = specialDatesDue(list, today)
    if (!due.length) return 0
    const have = await existingTodos(due.map(({ friend, date, on }) => specialTodoId(friend.id, date.key, on)))
    const byFriend = new Map<string, typeof due>()
    for (const d of due) byFriend.set(d.friend.id, [...(byFriend.get(d.friend.id) ?? []), d])
    for (const [fid, dates] of byFriend) {
      try {
        for (const { friend, date, on } of dates) {
          const year = Number(on.slice(0, 4))
          const id = specialTodoId(friend.id, date.key, on)
          const mine = !have.has(id)
          if (mine) {
            await saveTodo({
              id, title: `${date.label} · ${firstName(friend)}`, category: 'Task', due: on,
              done: false, done_at: null, created_at: now.toISOString(), friend_id: friend.id,
            })
            made++
          }
          const seen = { moved: false }
          await friends.patchWith(fid, (f) => {
            const cur = f.special_dates.find((d) => d.key === date.key)
            if (!cur || cur.day !== date.day || cur.month !== date.month) { seen.moved = true; return null }
            if ((cur.task_year ?? 0) >= year) return null
            return { special_dates: f.special_dates.map((d) => (d.key === date.key ? { ...d, task_year: year } : d)) }
          })
          if (seen.moved && mine) { await deleteTodo(id); made-- }
        }
      } catch (e) {
        console.error(`special dates ${fid}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  } catch (e) {
    console.error(`special dates: ${e instanceof Error ? e.message : String(e)}`)
  }
  return made
}

/**
 * Birthdays into the task list, 7 days ahead (20.12): for each friend whose birthday is 0..7 days
 * away and has no to-do for that year yet, a Task "<name>'s birthday" due that day, tied to them.
 * The friend remembers the year, so a ticked or trashed birthday stays gone until next year.
 * Then the same for each friend's special dates (anniversaries…), in the same run.
 * Runs only on the server's current rows (never an old device copy), skips friends with unsent
 * changes, never re-sends a to-do that exists, saves the to-do before marking the friend, and
 * marks only its own column so edits made meanwhile are kept. Never throws: anything missed is tried next load.
 */
export function runBirthdays(today: string, now: Date = new Date()): Promise<number> {
  if (running) return running
  running = (async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0
      const list = (await friends.fresh()).filter((f) => !f.queued)
      return (await birthdays(list, today, now)) + (await specialDates(list, today, now))
    } catch (e) {
      console.error(`birthdays: ${e instanceof Error ? e.message : String(e)}`)
      return 0
    }
  })().finally(() => { running = null })
  return running
}
