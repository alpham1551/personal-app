// Groceries rules (pure). Phase 4, Task 2. Decisions D2–D4 and P4.1–P4.4 in the phase-4 plan.
import { norm } from './norm'
import { bucharestDate } from '../health/measure'

export type Group = { id: string; kind: 'category' | 'frequency'; name: string; position: number }
export type Item = {
  id: string
  name: string
  category_id: string
  frequency_id: string
  position: number
  qty: number
  auto_added: boolean
  queued?: true
}
/**
 * One tick = one line ("bought now"); the same item ticked twice = 2 lines. day = the Bucharest date of the tick
 * (auto-add counts those). trip_id = the shopping trip it was bought on, set when that trip ends (2.01.2027); lines
 * ticked before trips came back have none. item_id null = item deleted before migration 0017 made deletes cascade.
 */
export type TripLine = { id: string; item_id: string | null; name: string; qty: number; bought_at: string; day: string; trip_id?: string | null }
/** 2.01.2027: a shopping trip under way, kept on the phone that started it until it ends. */
export type OpenTrip = { id: string; started_at: string }
/** A finished trip as the server keeps it. */
export type Trip = { id: string; finished_at: string; day: string }
export type PastTrip = { key: string; at: string; lines: TripLine[] }
/** The how-often filter was removed; items still carry frequency_id in the database. */
export type Filter = { category: string | 'all' }
export type Section = { group: Group; items: Item[]; onList: number }

const DAY_MS = 86_400_000
const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position

/**
 * Every category in aisle order (all of them with "all", even empty; only the chosen one otherwise).
 * Inside a section: items on the list first, then the rest, each by position.
 * There is no "Uncategorized" section: every item has a category.
 */
export function sections(items: Item[], groups: Group[], filter: Filter): Section[] {
  const cats = groups.filter((g) => g.kind === 'category' && (filter.category === 'all' || g.id === filter.category)).sort(byPosition)
  return cats.map((group) => {
    const shown = items
      .filter((i) => i.category_id === group.id)
      .sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || byPosition(a, b))
    return { group, items: shown, onList: shown.filter((i) => i.qty > 0).length }
  })
}

/** 2.01.2027: compares rows by the repository's order: its categories, then the items inside each. Unknown ones last. */
export function repoOrder(items: Item[], groups: Group[]): (a: string | null, b: string | null) => number {
  const cats = new Map(groups.filter((g) => g.kind === 'category').map((g) => [g.id, g.position]))
  const rank = new Map(items.map((i) => [i.id, [cats.get(i.category_id) ?? Infinity, i.position]]))
  const of = (id: string | null) => (id && rank.get(id)) || [Infinity, Infinity]
  const cmp = (x: number, y: number) => (x === y ? 0 : x < y ? -1 : 1)
  return (a, b) => cmp(of(a)[0], of(b)[0]) || cmp(of(a)[1], of(b)[1])
}

/** What was ticked since the trip under way began. */
export const boughtOn = (trip: OpenTrip, lines: TripLine[]): TripLine[] =>
  lines.filter((l) => l.item_id && !l.trip_id && Date.parse(l.bought_at) >= Date.parse(trip.started_at))

/** A trip nobody ended: 12 h after it began it ends by itself, so the next one starts clean. */
export const tripExpired = (trip: OpenTrip, now: Date): boolean => !(now.getTime() - Date.parse(trip.started_at) < DAY_MS / 2)

/** Past trips, newest first. Lines without a trip (ticked before 2.01.2027) are bundled by the day they were ticked. */
export function pastTrips(lines: TripLine[]): PastTrip[] {
  const by = new Map<string, PastTrip>()
  for (const l of lines) {
    const key = l.trip_id ?? `day:${l.day}`
    const t = by.get(key)
    if (!t) by.set(key, { key, at: l.bought_at, lines: [l] })
    else {
      t.lines.push(l)
      if (Date.parse(l.bought_at) > Date.parse(t.at)) t.at = l.bought_at
    }
  }
  return [...by.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter(Boolean)
/**
 * The typed text is this item's name, any case, no diacritics. 21.12: names are "Romanian / English"
 * ("Lapte / Milk"), so either half alone also counts: "lapte" and "milk" both find it.
 */
export const same = (name: string, typed: string) => {
  const t = norm(nextName(typed))
  return [name, ...name.split(' / ')].some((n) => norm(nextName(n)) === t)
}

/**
 * Strict match for the search bar's Enter action (D7): items whose words start with the typed words, exact name first.
 * The loose suggest() below is only for the grocery add bar, where a wrong hit costs one tap, not a wrong add.
 */
export function prefixMatches<T extends { name: string }>(query: string, items: T[], limit = 4): T[] {
  const q = words(query)
  if (q.length === 0) return []
  const hits = items.filter((i) => { const w = words(i.name); return q.every((p) => w.some((x) => x.startsWith(p))) })
  const exact = hits.filter((i) => same(i.name, query))
  return [...exact, ...hits.filter((i) => !exact.includes(i))].slice(0, limit)
}

/** Edit distance with swaps of two neighbours counted as one (optimal string alignment). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/** Word without a Romanian/English plural or article ending: "banane"/"banana" → "banan", "ouă"/"ou" → "ou". */
const stem = (w: string) => (w.length > 3 ? w.replace(/(urile|uri|ele|ile|ul|le|es|s|e|i|a)$/, '') : w)

/** How well one typed word fits one word of a name: 4 same, 3 start of it, 2 same stem, 1 a typo or two, 0 no. */
function wordScore(q: string, w: string): number {
  if (q === w) return 4
  if (w.startsWith(q)) return 3
  if (stem(q) === stem(w)) return 2
  // A typo keeps the first letter: otherwise "pere" would find "Mere" (review, 20.12).
  if (q.length >= 4 && q[0] === w[0]) {
    const max = q.length >= 7 ? 2 : 1
    if (editDistance(q, w) <= max || (w.length > q.length && editDistance(q, w.slice(0, q.length)) <= 1)) return 1
  }
  return 0
}

/** 0 = no match; else the weakest typed word's score, so every typed word must fit some word of the name (any order). */
export function matchScore(query: string, name: string): number {
  const q = words(query), w = words(name)
  if (q.length === 0) return 0
  return Math.min(...q.map((p) => Math.max(0, ...w.map((x) => wordScore(p, x)))))
}

/**
 * 20.12: catalog items like the typed text: same name, start of a word, singular/plural, missing
 * diacritics, any word order, or a typo of 1–2 letters. Best first. No AI: "milk" will not find "lapte".
 */
export function suggest<T extends { name: string }>(query: string, items: T[], limit = 4): T[] {
  if (words(query).length === 0) return []
  return items
    .map((i) => ({ i, s: same(i.name, query) ? 5 : matchScore(query, i.name) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i.name.length - b.i.name.length)
    .slice(0, limit)
    .map((x) => x.i)
}

export type TopAction = { kind: 'inc'; item: Item } | { kind: 'ask'; name: string } | { kind: 'none' }

/**
 * Enter in the top add bar (20.12). The same name (any case, no diacritics) adds 1 to that item.
 * Anything else is a new item: the screen asks for its category. Suggestions are picked by tapping.
 */
export function enterTop(query: string, items: Item[]): TopAction {
  const name = nextName(query)
  if (!name) return { kind: 'none' }
  const exact = items.find((i) => same(i.name, query))
  if (exact) return { kind: 'inc', item: exact }
  return { kind: 'ask', name }
}

/**
 * 20.12: the checkbox = bought now. The item leaves the list (qty 0, no longer automatic) but stays in the
 * repository for a one-tap re-add; its quantity goes into a new archive line.
 */
export function tickItem(item: Item, now: Date, id: string): { line: TripLine; item: Item } {
  const at = now.toISOString()
  return {
    line: { id, item_id: item.id, name: item.name, qty: Math.min(99, Math.max(1, item.qty)), bought_at: at, day: bucharestDate(now) },
    item: { ...item, qty: 0, auto_added: false },
  }
}

/** 20.12 untick (archive or Undo): the line's quantity goes back on the list, added to any re-added since (max 99). */
export function untickItem(line: TripLine, item: Item): Item {
  return { ...item, qty: Math.min(99, item.qty + line.qty), auto_added: false }
}

const isoToUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const utcToIso = (t: number) => new Date(t).toISOString().slice(0, 10)

/** The Bucharest date of the Saturday on or after today (Saturday itself → today). */
export function shoppingSaturday(now: Date): string {
  const today = isoToUtc(bucharestDate(now))
  const weekday = new Date(today).getUTCDay() // 0 = Sunday … 6 = Saturday
  return utcToIso(today + (6 - weekday) * DAY_MS)
}

/**
 * D3/D4: items not on the list that were bought on more than 2 distinct days in the last 30 days
 * (20.12: a "trip" = one Bucharest day with at least one tick). qty = the latest tick's quantity (at least 1).
 */
export function autoAddCandidates(items: Item[], lines: TripLine[], now: Date): { item: Item; qty: number }[] {
  const from = now.getTime() - 30 * DAY_MS
  const recent = lines.filter((l) => {
    const t = Date.parse(l.bought_at)
    return l.item_id != null && t > from && t <= now.getTime()
  })
  const out: { item: Item; qty: number }[] = []
  for (const item of items) {
    if (item.qty > 0) continue
    const mine = recent.filter((l) => l.item_id === item.id)
    if (new Set(mine.map((l) => l.day)).size <= 2) continue
    const last = mine.reduce((a, b) => (Date.parse(b.bought_at) > Date.parse(a.bought_at) ? b : a))
    out.push({ item, qty: Math.max(1, last.qty) })
  }
  return out
}

/** Trimmed, inner runs of spaces collapsed. */
export const nextName = (name: string) => name.trim().replace(/\s+/g, ' ')
export const validName = (name: string) => { const n = nextName(name); return n.length >= 1 && n.length <= 120 }
