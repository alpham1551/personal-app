// Groceries data: Supabase + offline outbox (pattern of src/data/meals.ts). Phase 4, Task 3.
import { supabase } from './supabase'
import { clearRefusals, createLog, isNetworkError, listRefusals, messageOf, recordRefusal } from './outbox'
import { listsChanged } from '../lists/events'
import { autoAddCandidates, shoppingSaturday, type Group, type Item, type Trip, type TripLine } from '../lists/groceries'
import { isExpired } from '../lists/archive'
import { bucharestDate } from '../health/measure'

export type Groceries = { groups: Group[]; items: Item[]; lines: TripLine[]; autoaddWeek: string | null }

/** 20.12: `got` (shopping mode) is gone from the app but still written as false for one release. */
type ItemRow = Omit<Item, 'queued'> & { got: false }
/** One line per tick; trip_id is filled when its shopping trip ends (2.01.2027). */
type LineRow = { id: string; item_id: string | null; name: string; qty: number; bought_at: string; day: string; trip_id: string | null }
/** Before 20.12 a line belonged to a finished trip. */
type OldLineRow = { id: string; trip_id: string; item_id: string | null; name: string; qty: number }
type TripRow = { id: string; finished_at: string; day: string }
type Op =
  | { op: 'item'; item: ItemRow }
  | { op: 'delItem'; id: string }
  | { op: 'group'; group: Group }
  | { op: 'delGroup'; id: string }
  | { op: 'line'; line: LineRow }
  | { op: 'delLine'; id: string }
  | { op: 'autoadd'; week: string }
  /** 2.01.2027: a trip ended: the trip itself, then its lines point to it. */
  | { op: 'endTrip'; trip: Trip; lines: string[] }
  /** 20.12: only from a phone that queued a trip on the old app; sent as plain lines (tripLines), never dropped. */
  | { op: 'trip'; trip: TripRow; lines: OldLineRow[] }
/** The trip op of the old keyed outbox also carried the cleared items. */
type OldTripOp = { op: 'trip'; trip: TripRow; lines: OldLineRow[]; items?: ItemRow[] }

const CACHE = 'cache:groceries'
const LOG = 'outbox:groceries'
const DAY_MS = 86_400_000

const itemRow = (i: Item): ItemRow => ({
  id: i.id, name: i.name, category_id: i.category_id, frequency_id: i.frequency_id,
  position: i.position, qty: i.qty, got: false, auto_added: i.auto_added,
})
const lineRow = (l: TripLine): LineRow => ({ id: l.id, item_id: l.item_id, name: l.name, qty: l.qty, bought_at: l.bought_at, day: l.day, trip_id: l.trip_id ?? null })
/** 20.12: a queued old trip's lines carry the trip's finish time and day, so the trip itself is no longer needed. */
const tripLines = (o: { trip: TripRow; lines: OldLineRow[] }): LineRow[] =>
  o.lines.map((l) => ({ id: l.id, item_id: l.item_id, name: l.name, qty: l.qty, bought_at: o.trip.finished_at, day: o.trip.day, trip_id: null }))
const toLine = (r: any): TripLine => ({
  id: r.id, item_id: r.item_id ?? null, name: r.name, qty: Number(r.qty), bought_at: r.bought_at, day: r.day, ...(r.trip_id ? { trip_id: r.trip_id } : {}),
})
const groupRow = (g: Group): Group => ({ id: g.id, kind: g.kind, name: g.name, position: g.position })

async function check(p: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await p
  if (error) throw error
}

/** Each op is idempotent (client ids, upsert on id), so a retry after a lost connection never duplicates. */
async function send(o: Op): Promise<void> {
  switch (o.op) {
    case 'item': return check(supabase.from('grocery_item').upsert(o.item, { onConflict: 'id' }))
    case 'delItem': return check(supabase.from('grocery_item').delete().eq('id', o.id))
    case 'group': return check(supabase.from('grocery_group').upsert(o.group, { onConflict: 'id' }))
    case 'delGroup': return check(supabase.from('grocery_group').delete().eq('id', o.id))
    case 'autoadd': return check(supabase.from('settings').upsert({ grocery_autoadd_week: o.week }, { onConflict: 'user_id' }))
    case 'line': return check(supabase.from('grocery_trip_line').upsert(o.line, { onConflict: 'id' }))
    case 'delLine': return check(supabase.from('grocery_trip_line').delete().eq('id', o.id))
    case 'endTrip':
      await check(supabase.from('grocery_trip').upsert(o.trip, { onConflict: 'id' }))
      // An update, not an upsert: a line deleted meanwhile (its item is gone) must not come back.
      return check(supabase.from('grocery_trip_line').update({ trip_id: o.trip.id }).in('id', o.lines))
    case 'trip':
      if (o.lines.length) await check(supabase.from('grocery_trip_line').upsert(tripLines(o), { onConflict: 'id' }))
  }
}

const keyOf = (o: Op): string => {
  switch (o.op) {
    case 'item': return `item:${o.item.id}`
    case 'delItem': return `item:${o.id}`
    case 'group': return `group:${o.group.id}`
    case 'delGroup': return `group:${o.id}`
    case 'autoadd': return 'setting:autoadd'
    // Tick and untick of one line share a key; they are never adjacent (each carries an item op after the line op).
    case 'line': return `line:${o.line.id}`
    case 'delLine': return `line:${o.id}`
    case 'endTrip': case 'trip': return `trip:${o.trip.id}`
  }
}

/** The old outbox kept one op per key ({ key: op }); turn it into the ordered log, trips split into trip + item ops. */
function migrate() {
  try {
    const old = JSON.parse(localStorage.getItem(LOG) ?? 'null')
    if (!old || typeof old !== 'object' || Array.isArray(old)) return
    const ops: Op[] = []
    for (const o of Object.values(old) as (Op | OldTripOp)[]) {
      if (o.op === 'trip') {
        const t = o as OldTripOp
        ops.push({ op: 'trip', trip: t.trip, lines: t.lines })
        for (const item of t.items ?? []) ops.push({ op: 'item', item })
      } else ops.push(o)
    }
    localStorage.removeItem(LOG)
    for (const o of ops) log.append(o)
  } catch { /* unreadable: leave it */ }
}

/** The op saveOp is waiting on, if the server refuses it during a flush: its message is thrown, not stored. */
const awaited = new Map<string, string | null>()
function onRefuse(o: Op, message: string) {
  const k = JSON.stringify(o)
  if (awaited.has(k)) awaited.set(k, message)
  else recordRefusal('groceries', message)
}

/** A sent op also lands in the cache, so the cache never lags behind the server. */
async function sendAndRemember(o: Op): Promise<void> {
  await send(o)
  rememberOp(o)
}

const log = createLog<Op>(LOG, sendAndRemember, isNetworkError, keyOf, onRefuse)
migrate()

const EMPTY: Groceries = { groups: [], items: [], lines: [], autoaddWeek: null }
/**
 * 20.12: a copy saved by the old app has trip lines without id, bought_at or day: they get them from the
 * trip (finished_at). An invented id matches nothing on the server; the next online load replaces these lines.
 */
function oldLine(l: any): TripLine {
  const at: string = l.bought_at ?? l.finished_at
  return { id: l.id ?? crypto.randomUUID(), item_id: l.item_id ?? null, name: l.name, qty: Number(l.qty), bought_at: at, day: l.day ?? bucharestDate(new Date(at)) }
}
function readCache(): Groceries {
  try {
    const g: Groceries = { ...EMPTY, ...JSON.parse(localStorage.getItem(CACHE) ?? '{}') }
    if (!g.lines.some((l: any) => !l.id || !l.bought_at || !l.day)) return g
    const fixed = { ...g, lines: g.lines.map(oldLine) }
    remember(fixed) // once, so the invented ids stay the same from now on
    return fixed
  } catch { return EMPTY }
}
function remember(g: Groceries) {
  try { localStorage.setItem(CACHE, JSON.stringify(g)) } catch { /* storage full */ }
}

function hasCopy(): boolean {
  try { return localStorage.getItem(CACHE) !== null } catch { return false }
}

/** Only the most recently started load may write the cache; a sent op also counts as newer than any running load. */
let loadSeq = 0
let saveSeq = 0
function rememberOp(o: Op) {
  loadSeq++
  saveSeq++
  remember(apply(readCache(), [o], false))
}

const toGroup = (r: any): Group => ({ id: r.id, kind: r.kind, name: r.name, position: Number(r.position) })
const toItem = (r: any): Item => ({
  id: r.id, name: r.name, category_id: r.category_id, frequency_id: r.frequency_id,
  position: Number(r.position), qty: Number(r.qty), auto_added: !!r.auto_added,
})

/** Ops on top of server (or cached) state, in the order they were made; `mark` flags queued items. */
function apply(g: Groceries, ops: Op[], mark: boolean): Groceries {
  const groups = new Map(g.groups.map((x) => [x.id, x]))
  const items = new Map<string, Item>(g.items.map((x) => [x.id, x]))
  // By line id, so a line the server already has (partly sent) is never doubled.
  const lines = new Map(g.lines.map((l) => [l.id, l]))
  let autoaddWeek = g.autoaddWeek
  for (const o of ops) {
    if (o.op === 'item') {
      const { got: _got, ...item } = o.item // got: written, never read (20.12)
      items.set(item.id, mark ? { ...item, queued: true } : item)
    } else if (o.op === 'delItem') {
      items.delete(o.id)
      for (const [id, l] of lines) if (l.item_id === o.id) lines.delete(id) // 20.12: its archive lines go too (cascade)
    }
    else if (o.op === 'group') groups.set(o.group.id, o.group)
    else if (o.op === 'delGroup') groups.delete(o.id)
    else if (o.op === 'autoadd') autoaddWeek = o.week
    else if (o.op === 'line') lines.set(o.line.id, toLine(o.line))
    else if (o.op === 'delLine') lines.delete(o.id)
    else if (o.op === 'endTrip') {
      for (const id of o.lines) { const l = lines.get(id); if (l) lines.set(id, { ...l, trip_id: o.trip.id }) }
    }
    else for (const l of tripLines(o)) lines.set(l.id, toLine(l))
  }
  return {
    groups: [...groups.values()].sort((a, b) => a.position - b.position),
    items: [...items.values()].sort((a, b) => a.position - b.position),
    lines: [...lines.values()],
    autoaddWeek,
  }
}

/** Queued ops on top; 20.12: lines past the 30 days are hidden even before the server's nightly delete. */
function withQueue(g: Groceries, now: Date): Groceries {
  const out = apply(g, log.entries(), true)
  return { ...out, lines: out.lines.filter((l) => !isExpired(l.bought_at, now)) }
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** The groceries as this device knows them, at once and without the network. Null when never loaded here. */
export function peekGroceries(): Groceries | null {
  return hasCopy() ? withQueue(readCache(), new Date()) : null
}

/** Groups, catalog items, archive lines ticked in the last 30 days, the last auto-add week. From the cache when offline. */
export async function loadGroceries(now: Date = new Date()): Promise<Groceries> {
  if (offline()) return withQueue(readCache(), now)
  const mine = ++loadSeq
  const saves = saveSeq, hadCopy = hasCopy()
  const since = new Date(now.getTime() - 30 * DAY_MS).toISOString()
  let g: Groceries
  try {
    const [groups, items, lines, settings] = await Promise.all([
      supabase.from('grocery_group').select('id,kind,name,position').order('position', { ascending: true }),
      supabase.from('grocery_item').select('id,name,category_id,frequency_id,position,qty,auto_added').order('position', { ascending: true }),
      // 20.12: lines by their own tick time (migration 0017), no longer through their trip.
      supabase.from('grocery_trip_line').select('id,item_id,name,qty,bought_at,day,trip_id').gte('bought_at', since),
      supabase.from('settings').select('grocery_autoadd_week').maybeSingle(),
    ])
    for (const r of [groups, items, lines, settings]) if (r.error) throw r.error
    g = {
      groups: ((groups.data ?? []) as any[]).map(toGroup),
      items: ((items.data ?? []) as any[]).map(toItem),
      lines: ((lines.data ?? []) as any[]).map(toLine),
      autoaddWeek: (settings.data as any)?.grocery_autoadd_week ?? null,
    }
    if (mine === loadSeq) remember(g)
    // A save landed while this answer was on its way: the device copy is the newer one.
    if (saves !== saveSeq && hadCopy) g = readCache()
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    g = readCache()
  }
  return withQueue(g, now)
}

/**
 * Saves ops in the order given, after anything still queued (so replay order = order of actions).
 * Nothing queued and no flush running: sent directly; on a network error the unsent rest is queued.
 * A server refusal of these ops rejects with its message word for word.
 */
async function saveOps(ops: Op[]): Promise<'saved' | 'queued'> {
  const result = await saveInOrder(ops)
  listsChanged()
  return result
}

async function saveInOrder(ops: Op[]): Promise<'saved' | 'queued'> {
  if (offline()) {
    for (const o of ops) log.append(o)
    return 'queued'
  }
  if (log.size() > 0 || log.flushing()) {
    const keys = ops.map((o) => JSON.stringify(o))
    for (const k of keys) awaited.set(k, null)
    try {
      for (const o of ops) log.append(o)
      await log.flush()
      const refused = keys.map((k) => awaited.get(k)).find((m) => m)
      if (refused) throw new Error(refused)
    } finally {
      for (const k of keys) awaited.delete(k)
    }
    const left = new Set(log.entries().map((o) => JSON.stringify(o)))
    return keys.some((k) => left.has(k)) ? 'queued' : 'saved'
  }
  for (let i = 0; i < ops.length; i++) {
    try {
      await send(ops[i])
    } catch (e) {
      if (!isNetworkError(e)) throw new Error(messageOf(e))
      for (const o of ops.slice(i)) log.append(o)
      return 'queued'
    }
    rememberOp(ops[i])
  }
  return 'saved'
}

const saveOp = (o: Op) => saveOps([o])

export function saveItem(item: Item): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'item', item: itemRow(item) })
}
export function deleteItem(id: string): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'delItem', id })
}
export function saveGroup(group: Group): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'group', group: groupRow(group) })
}
export function deleteGroup(id: string): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'delGroup', id })
}
export function setAutoaddWeek(saturday: string): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'autoadd', week: saturday })
}

/** 20.12 tick: the archive line first, then the item off the list, in one call so they replay in that order. */
export function saveTick(line: TripLine, item: Item): Promise<'saved' | 'queued'> {
  return saveOps([{ op: 'line', line: lineRow(line) }, { op: 'item', item: itemRow(item) }])
}
/** 20.12 untick (Undo or archive): the line goes, the item comes back with its quantity (untickItem). */
export function saveUntick(line: TripLine, item: Item): Promise<'saved' | 'queued'> {
  return saveOps([{ op: 'delLine', id: line.id }, { op: 'item', item: itemRow(item) }])
}

/** 2.01.2027: ends a shopping trip: its lines become one entry in the trip history. */
export function saveTrip(trip: Trip, lineIds: string[]): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'endTrip', trip, lines: lineIds })
}

let running: Promise<number> | null = null

/**
 * D4: once per shopping week, puts back on the list every item bought in 3+ trips in the last
 * 30 days (qty = last bought). Returns how many were added; a second call in the same week adds 0.
 */
export function runAutoAdd(now: Date): Promise<number> {
  running ??= (async () => {
    const g = await loadGroceries(now)
    const week = shoppingSaturday(now)
    if (g.autoaddWeek === week) return 0
    const add = autoAddCandidates(g.items, g.lines, now)
    const ops: Op[] = add.map(({ item, qty }) => ({ op: 'item', item: itemRow({ ...item, qty, auto_added: true }) }))
    await saveOps([...ops, { op: 'autoadd', week }])
    return add.length
  })().finally(() => { running = null })
  return running
}

export function flushGroceries(): Promise<number> {
  return log.flush()
}
export const groceriesPending = (): boolean => log.size() > 0

/** Server refusals of queued grocery saves, word for word, oldest first. */
export function groceryRefusals(): string[] { return listRefusals('groceries') }
export function clearGroceryRefusals(): void { clearRefusals('groceries') }

/** Grocery items to buy (qty > 0), from the cache when offline. */
export async function groceryBadge(): Promise<number> {
  const { items } = await loadGroceries()
  return items.filter((i) => i.qty > 0).length
}
