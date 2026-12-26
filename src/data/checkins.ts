import { supabase } from './supabase'
import { createOutbox, createWriteGuard, isNetworkError, messageOf, type Outbox } from './outbox'
import { EMPTY_DAY, STORED, type CheckId, type DayChecks, type StoredId } from '../health/checks'

/**
 * One save: the checks that changed on one day. Only these are sent, so a tick here never undoes a
 * tick made on another device. (A day queued by an earlier version names all five old checks; Movement is still stored.)
 * Built-in checks are columns of checkin_day; an item the user added (20.12) is a row of energy_tick.
 */
type Patch = { day: string; [id: string]: string | boolean }

/** Fired on window when a check is ticked and when its save settles, so the Health circles repaint. */
export const CHECKINS_CHANGED = 'checkins:changed'
const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHECKINS_CHANGED)) }

const CACHE = 'cache:checkins'
const COLUMNS = ['day', ...STORED].join(',')
const isStored = (k: string): k is StoredId => (STORED as string[]).includes(k)
/** Supabase answers at most 1000 rows per read: a long range (History's Year view) is read page by page. */
const PAGE = 1000
async function readTicks(from: string, to: string): Promise<{ data: any[]; error: unknown }> {
  const out: any[] = []
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await supabase.from('energy_tick').select('day,item_id,done').gte('day', from).lte('day', to)
      .order('day').order('item_id').range(at, at + PAGE - 1)
    if (error) return { data: [], error }
    const rows = (data ?? []) as any[]
    out.push(...rows)
    if (rows.length < PAGE) return { data: out, error: null }
  }
}

/** The ticks a patch names, keyed by check id. */
function ticksOf(patch: Partial<Patch> | undefined): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(patch ?? {})) if (k !== 'day' && typeof v === 'boolean') out[k] = v
  return out
}

async function send(patch: Patch): Promise<void> {
  const cols: { day: string } & Partial<Record<StoredId, boolean>> = { day: patch.day }
  const rows: { day: string; item_id: string; done: boolean }[] = []
  for (const [k, v] of Object.entries(ticksOf(patch))) {
    if (isStored(k)) cols[k] = v
    else rows.push({ day: patch.day, item_id: k, done: v })
  }
  if (Object.keys(cols).length > 1) {
    const { error } = await supabase.from('checkin_day').upsert(cols, { onConflict: 'user_id,day' })
    if (error) throw error
  }
  if (rows.length) {
    const { error } = await supabase.from('energy_tick').upsert(rows, { onConflict: 'user_id,day,item_id' })
    if (error) throw error
  }
}

function readCache(): Record<string, DayChecks> {
  try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}') ?? {} } catch { return {} }
}
function remember(days: Record<string, DayChecks>) {
  try { localStorage.setItem(CACHE, JSON.stringify({ ...readCache(), ...days })) } catch { /* storage full */ }
}

const toDay = (r: any): DayChecks => {
  const d = { ...EMPTY_DAY }
  for (const id of STORED) d[id] = r?.[id] === true
  return d
}

/** `base` with the checks a patch names. */
function patched(base: DayChecks, patch: Partial<Patch> | undefined): DayChecks {
  return { ...base, ...ticksOf(patch) }
}

/** The ticks of added items (energy_tick rows) put onto their days. */
function withTicks(days: Record<string, DayChecks>, ticks: any[]): Record<string, DayChecks> {
  const out = { ...days }
  for (const t of ticks) {
    const day = String(t.day)
    out[day] = { ...(out[day] ?? EMPTY_DAY), [String(t.item_id)]: t.done === true }
  }
  return out
}

const guard = createWriteGuard<Patch>()

// Saves run one at a time, in the order they were made: the server never receives an older value
// of a check after a newer one.
let chain: Promise<unknown> = Promise.resolve()
function inOrder<R>(run: () => Promise<R>): Promise<R> {
  const result = chain.then(run)
  chain = result.catch(() => undefined)
  return result
}

/** Once the server has a patch, the copy saved on this device has it too. */
async function sendAndRemember(patch: Patch): Promise<void> {
  await send(patch)
  remember({ [patch.day]: patched(readCache()[patch.day] ?? EMPTY_DAY, patch) })
}

// What is sent is the day's queue as it stands when its turn comes: a newer tick may have gone out since.
const outbox: Outbox<Patch> = createOutbox<Patch>('outbox:checkins', (patch) => guard.track(`day:${patch.day}`, patch, () => inOrder(async () => {
  const queued = outbox.items()[patch.day]
  if (queued) await sendAndRemember(queued)
})), isNetworkError)

/** The day as saved on this device: the last loaded day with queued (unsent) ticks on top. Null when there is neither. */
function savedDay(day: string): DayChecks | null {
  const loaded = readCache()[day]
  const queued = outbox.items()[day]
  return loaded || queued ? patched(loaded ?? EMPTY_DAY, queued) : null
}

/** Ticks still on their way to the server already count. */
function withFlying(day: string, base: DayChecks): DayChecks {
  return guard.flying().reduce((d, patch) => (patch.day === day ? patched(d, patch) : d), base)
}

/**
 * What this device knows about a day, at once and without the network. A day not loaded yet starts
 * with nothing ticked; null only when no day was ever loaded here.
 */
export function peekDay(day: string): DayChecks | null {
  const saved = savedDay(day) ?? (Object.keys(readCache()).length ? EMPTY_DAY : null)
  return saved && withFlying(day, saved)
}

const localDay = (day: string): DayChecks => withFlying(day, savedDay(day) ?? EMPTY_DAY)

async function readDay(day: string): Promise<DayChecks> {
  const [cols, ticks] = await Promise.all([
    supabase.from('checkin_day').select(COLUMNS).eq('day', day).maybeSingle(),
    supabase.from('energy_tick').select('day,item_id,done').eq('day', day),
  ])
  if (cols.error) throw cols.error
  if (ticks.error) throw ticks.error
  return withTicks({ [day]: toDay(cols.data) }, (ticks.data ?? []) as any[])[day]
}

export async function getDay(day: string): Promise<DayChecks> {
  try {
    const d = await guard.fresh(() => readDay(day), () => savedDay(day) !== null)
    if (d) remember({ [day]: d })
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
  }
  return localDay(day)
}

export async function listDays(from: string, to: string): Promise<Record<string, DayChecks>> {
  const inRange = (day: string) => day >= from && day <= to
  const cached = () => Object.fromEntries(Object.entries(readCache()).filter(([day]) => inRange(day)))
  let out: Record<string, DayChecks>
  try {
    const days = await guard.fresh(async () => {
      // The day columns are asked first, then the added-item ticks (paged); both run at once.
      const colsP = supabase.from('checkin_day').select(COLUMNS).gte('day', from).lte('day', to).then((r) => r)
      const [cols, ticks] = await Promise.all([colsP, readTicks(from, to)])
      if (cols.error) throw cols.error
      if (ticks.error) throw ticks.error
      const base = Object.fromEntries(((cols.data ?? []) as any[]).map((r) => [r.day as string, toDay(r)]))
      return withTicks(base, (ticks.data ?? []) as any[])
    }, () => Object.keys(cached()).length > 0)
    if (days) remember(days)
    out = days ?? cached()
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    out = cached()
  }
  for (const [day, q] of Object.entries(outbox.items())) if (inRange(day)) out[day] = patched(out[day] ?? EMPTY_DAY, q)
  for (const { day } of guard.flying()) if (inRange(day)) out[day] = withFlying(day, out[day] ?? EMPTY_DAY)
  return out
}

/** Ticks or unticks one check. The tick counts from this call, before the server answers. */
export function setCheck(day: string, id: CheckId, done: boolean): Promise<'saved' | 'queued'> {
  const patch: Patch = { day, [id]: done }
  const saving = guard.track(`${day}:${id}`, patch, () => inOrder(() => saveCheck(patch, id)))
  changed()
  void saving.then(changed, changed) // a refused tick goes back too
  return saving
}

async function saveCheck(patch: Patch, id: CheckId): Promise<'saved' | 'queued'> {
  const { day } = patch
  const queue = () => { outbox.put(day, { ...outbox.items()[day], ...patch }); return 'queued' as const }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  try {
    await sendAndRemember(patch)
  } catch (e) {
    if (isNetworkError(e)) return queue()
    throw new Error(messageOf(e))
  }
  // An older queued value of this check must not be sent after this one.
  const queued = outbox.items()[day]
  if (queued && id in queued) {
    const { [id]: _sent, ...rest } = queued
    if (Object.keys(rest).length > 1) outbox.put(day, rest as Patch)
    else outbox.remove(day)
  }
  return 'saved'
}

export function flushCheckins(): Promise<number> {
  return outbox.flush()
}
export const checkinsPending = () => outbox.size() > 0
