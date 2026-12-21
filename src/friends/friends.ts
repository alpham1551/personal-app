import { addDays, daysBetween } from '../lists/todos'
import type { CityRule } from '../data/settings'

// Friends rules (20.12). Dates are Bucharest yyyy-mm-dd strings; birthdays are day + month, year optional.

/**
 * 20.12: every friendship starts as an acquaintance and can move up to friend, then close friend.
 * Bottom to top; nothing below Acquaintance ("Contact" and "not set" removed).
 */
export const CLOSENESS = ['Acquaintance', 'Friend', 'Close friend'] as const
export type Closeness = (typeof CLOSENESS)[number]
export const DEFAULT_CLOSENESS: Closeness = 'Acquaintance'
/** Anything else (empty, the old "Contact", a typo) counts as the first step. */
export const toCloseness = (v: unknown): Closeness => (CLOSENESS as readonly unknown[]).includes(v) ? v as Closeness : DEFAULT_CLOSENESS

/** Row colour by closeness (20.12): Friend yellow, Close friend blue, Acquaintance unchanged. */
export const closenessTone = (c: Closeness): 'friend' | 'close' | null => (c === 'Friend' ? 'friend' : c === 'Close friend' ? 'close' : null)

/** A word starting with "volunt" (volunteer, Volunteers, Romanian voluntar) in the circle or "know from" words; "involuntary" is not one. */
export const mentionsVolunteer = (circle: string | null | undefined, knowFrom: string | null | undefined): boolean =>
  /\bvolunt/i.test(`${circle ?? ''} ${knowFrom ?? ''}`)

/**
 * The circle to save: with a volunteer circle set (settings), anyone mentioned as a volunteer goes into it.
 * A partner stays Partner. Unset = the circle as typed. The "know from" words are never changed.
 * The database trigger applies the same rule to every write.
 */
export function circleFor(circle: string | null, knowFrom: string | null | undefined, volunteerCircle: string | null = null): string | null {
  if (isPartner(circle)) return PARTNER
  return volunteerCircle && mentionsVolunteer(circle, knowFrom) ? volunteerCircle : circle
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** `word` as a whole word anywhere in `text`, case ignored (letters with diacritics count as letters). */
const hasWord = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(word)}(?![\\p{L}\\p{N}_])`, 'iu').test(text)

/**
 * The city guessed from the circle and "know from" words, by the user's city rules (settings): the first rule whose
 * `match` appears as a whole word wins. No rules or no match = no guess. Used only when the city is empty.
 * With a volunteer circle set, volunteers get no guess.
 */
export function cityFromKnown(
  circle: string | null | undefined, knowFrom: string | null | undefined,
  rules: readonly CityRule[] | null = null, volunteerCircle: string | null = null,
): string | null {
  if (!rules?.length) return null
  if (volunteerCircle && mentionsVolunteer(circle, knowFrom)) return null
  const s = `${circle ?? ''} ${knowFrom ?? ''}`
  return rules.find((r) => r.match.trim() && hasWord(s, r.match.trim()))?.city ?? null
}

/** The circle value for a partner (20.12): partner-list to-dos link to them. */
export const PARTNER = 'Partner'

/** "Partner", " partner ", "PARTNER" all count (review 20.12): a different case never quietly turns the link off. */
export const isPartner = (circle: string | null | undefined): boolean => !!circle && circle.trim().toLowerCase() === PARTNER.toLowerCase()

/** One line of what is known about them, in a free-text section ("Childhood", "Favourites", "Gifts given"…). */
export type FriendDetail = { section: string; label: string; value: string }
/** A yearly date (anniversary, name day…); `task_year` = the year its to-do was last made for, like bday_task_year. */
export type SpecialDate = { key: string; label: string; day: number; month: number; year: number | null; task_year: number | null }
/** A time spent together. */
export type Moment = { key: string; date: string; what: string; place: string | null }

export type Friend = {
  id: string
  name: string
  nickname: string | null
  birth_day: number | null
  birth_month: number | null
  birth_year: number | null
  /** The year a birthday to-do was last made for, so a trashed one does not come back that year. */
  bday_task_year: number | null
  city: string | null
  /** Grouped "Know them from" (Work, School, Neighbours…). */
  circle: string | null
  closeness: Closeness
  /** Free-text words as imported or typed, kept as written. */
  know_from: string | null
  work: string[]
  likes: string[]
  dislikes: string[]
  gifts: string[]
  family: string | null
  address: string | null
  email: string | null
  phone: string | null
  notes: string | null
  /** Row in the imported sheet (for the one-way copy back); null = added in the app. */
  sheet_row: number | null
  created_at: string
  /** yyyy-mm-dd the relationship started (partner), or null. */
  together_since: string | null
  /** In stored order; sections show in the order they first appear. */
  details: FriendDetail[]
  /** key = 4 lowercase hex, unique within the friend (part of the to-do id). */
  special_dates: SpecialDate[]
  /** key = 6 hex. */
  moments: Moment[]
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Ana Popa (Ani)" → "Ana Popa" */
export const displayName = (f: Pick<Friend, 'name'>): string => f.name.replace(/\s*\([^)]*\)\s*$/, '').trim() || f.name

/** What they are called: the nickname, else the first word of the name. */
export function firstName(f: Pick<Friend, 'name' | 'nickname'>): string {
  if (f.nickname) return f.nickname
  return displayName(f).split(/\s+/)[0]
}

export function initials(f: Pick<Friend, 'name'>): string {
  return displayName(f).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
}

const pad = (n: number) => String(n).padStart(2, '0')
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

/** Days in a month; no year = a leap year, so 29 Feb is allowed (same rule as the DatePicker). */
export const daysInMonth = (month: number, year: number | null): number => new Date(Date.UTC(year ?? 2024, month, 0)).getUTCDate()

/** A real yyyy-mm-dd day: "2026-13-45" and "2026-02-30" are not (review 20.12). */
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  return y >= 1000 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(m, y)
}

/** The birthday in a given year; 29 Feb falls on 28 Feb in other years. */
function inYear(day: number, month: number, year: number): string {
  const d = month === 2 && day === 29 && !isLeap(year) ? 28 : day
  return `${year}-${pad(month)}-${pad(d)}`
}

/** Next birthday on or after today, or null when no day + month is known. */
export function nextBirthday(f: Pick<Friend, 'birth_day' | 'birth_month'>, today: string): string | null {
  if (!f.birth_day || !f.birth_month) return null
  const y = Number(today.slice(0, 4))
  const now = inYear(f.birth_day, f.birth_month, y)
  return now >= today ? now : inYear(f.birth_day, f.birth_month, y + 1)
}

export function daysToBirthday(f: Pick<Friend, 'birth_day' | 'birth_month'>, today: string): number | null {
  const next = nextBirthday(f, today)
  return next ? daysBetween(today, next) : null
}

/** "27 Apr" or "27 Apr 1998" (day, month, year). */
export function birthdayText(f: Pick<Friend, 'birth_day' | 'birth_month' | 'birth_year'>): string {
  if (!f.birth_day || !f.birth_month) return ''
  return [f.birth_day, MONTHS[f.birth_month - 1], f.birth_year].filter(Boolean).join(' ')
}

/** Days since together_since (01.09.2026 → 20.12.2026 = 110); null when unset or still ahead. */
export function daysTogether(f: Pick<Friend, 'together_since'>, today: string): number | null {
  if (!f.together_since) return null
  const n = daysBetween(f.together_since, today)
  return n < 0 ? null : n
}

/** Next occurrence on or after today, birthday rules (29 Feb → 28 Feb); never before the date's own year. */
export function nextSpecialDate(sd: Pick<SpecialDate, 'day' | 'month' | 'year'>, today: string): string {
  const y = Math.max(Number(today.slice(0, 4)), sd.year ?? 0)
  const now = inYear(sd.day, sd.month, y)
  return now >= today ? now : inYear(sd.day, sd.month, y + 1)
}

export const inDays = (n: number): string => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)

/** Birthdays show up 7 days ahead (20.12). */
export const BIRTHDAY_AHEAD = 7

/** Friends whose birthday is 0..7 days away and has no to-do yet for that year. */
export function birthdaysDue(friends: Friend[], today: string): { friend: Friend; date: string }[] {
  const out: { friend: Friend; date: string }[] = []
  for (const f of friends) {
    const date = nextBirthday(f, today)
    if (!date || date > addDays(today, BIRTHDAY_AHEAD)) continue
    if ((f.bday_task_year ?? 0) >= Number(date.slice(0, 4))) continue
    out.push({ friend: f, date })
  }
  return out
}

/** Special dates show up 7 days ahead too, the same as birthdays (20.12). */
export const SPECIAL_AHEAD = BIRTHDAY_AHEAD

/** Special dates 0..7 days away with no to-do yet for that year (`on` = the day it falls on). */
export function specialDatesDue(friends: Friend[], today: string): { friend: Friend; date: SpecialDate; on: string }[] {
  const out: { friend: Friend; date: SpecialDate; on: string }[] = []
  const last = addDays(today, SPECIAL_AHEAD)
  for (const f of friends) {
    for (const date of f.special_dates) {
      const on = nextSpecialDate(date, today)
      if (on > last) continue
      if ((date.task_year ?? 0) >= Number(on.slice(0, 4))) continue
      out.push({ friend: f, date, on })
    }
  }
  return out
}

/**
 * The birthday to-do's id: the friend's id with the year in its last part, so two devices
 * making it on the same day write the same row instead of two.
 */
export function birthdayTodoId(friendId: string, year: number): string {
  return `${friendId.slice(0, 24)}b1d${year.toString(16).padStart(9, '0')}`
}

/** A to-do made by runBirthdays (cake icon on Today and in To-dos). */
export const isBirthdayTodo = (t: { id: string; friend_id: string | null }): boolean =>
  !!t.friend_id && t.id.slice(24, 27) === 'b1d' && t.id.slice(0, 24) === t.friend_id.slice(0, 24)

/**
 * A special date's to-do id: friend id prefix, 'da7', the date's key, then the day it falls on (`on`,
 * yyyy-mm-dd) packed in 5 hex as (year - 2000) << 9 | month << 5 | day (20.12). Same on every device,
 * so two runs write one row; a date moved to another day gets a new row even when the old one was
 * ticked (review 20.12). Position 24..27 tells it apart from a birthday to-do ('b1d'). Years 2000..4047.
 */
export function specialTodoId(friendId: string, key: string, on: string): string {
  const [y, m, d] = on.split('-').map(Number)
  const packed = ((y - 2000) << 9) | (m << 5) | d
  return `${friendId.slice(0, 24)}da7${key}${packed.toString(16).padStart(5, '0')}`
}

/** A to-do made for a special date (heart icon wherever a to-do icon is drawn). */
export const isSpecialDateTodo = (t: { id: string; friend_id: string | null }): boolean =>
  !!t.friend_id && t.id.slice(24, 27) === 'da7' && t.id.slice(0, 24) === t.friend_id.slice(0, 24)

/** n random lowercase hex characters (keys for special dates and moments). */
export function newKey(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(Math.ceil(n / 2)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, n)
}

/** Lower case, no diacritics: "Brașov" matches "brasov". */
export const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export type FriendFilter = { q: string; city: string; circle: string; closeness: string }
export const ALL = ''
export const NONE = '-'

/** One filter value: '' = all, '-' = not set yet, else an exact value. */
const keep = (want: string, have: string | null) => want === ALL || (want === NONE ? !have : have === want)

/** Everything search looks in; details, special dates and times together too (20.12). */
const searchText = (x: Friend): string => [
  x.name, x.nickname, x.city, x.circle, x.know_from, x.work.join(' '), x.likes.join(' '), x.gifts.join(' '), x.family, x.notes,
  ...x.details.flatMap((d) => [d.section, d.label, d.value]),
  ...x.special_dates.map((d) => d.label),
  ...x.moments.flatMap((m) => [m.what, m.place]),
].filter(Boolean).join(' ')

export function filterFriends(friends: Friend[], f: FriendFilter): Friend[] {
  const q = fold(f.q.trim())
  return friends
    .filter((x) => keep(f.city, x.city) && keep(f.circle, x.circle) && keep(f.closeness, x.closeness))
    .filter((x) => !q || fold(searchText(x)).includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'ro'))
}

/** The distinct values of one field for a filter dropdown: most used first, or A–Z (20.12: circles). */
export function valuesOf(friends: Friend[], key: 'city' | 'circle' | 'closeness', order: 'count' | 'name' = 'count'): { value: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const f of friends) { const v = f[key]; if (v) counts.set(v, (counts.get(v) ?? 0) + 1) }
  const byName = (a: { value: string }, b: { value: string }) => a.value.localeCompare(b.value, 'ro')
  return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => (order === 'name' ? 0 : b.count - a.count) || byName(a, b))
}

/** How many have no value in one field (the "not set" filter). */
export const countMissing = (friends: Friend[], key: 'city' | 'circle'): number => friends.filter((f) => !f[key]).length

/** "Business, Programmer" → ["Business", "Programmer"]; one item per comma or line. */
export const splitList = (s: string): string[] => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)
