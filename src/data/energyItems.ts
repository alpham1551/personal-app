import { supabase } from './supabase'
import { createLog, isNetworkError, messageOf } from './outbox'
import { mergeItems, type EnergyDef, type ItemRow } from '../health/checks'

/** Fired on window after an item is saved, so Life energy and Today repaint from the device copy. */
export const ENERGY_ITEMS_CHANGED = 'energy-items:changed'
const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(ENERGY_ITEMS_CHANGED)) }

const CACHE = 'cache:energy-items'
const LOG = 'outbox:energy-items'
const COLUMNS = 'id,title,label,icon,deadline,added_on,removed_on'

const rowOf = (r: ItemRow): ItemRow => ({
  id: r.id, title: r.title, label: r.label, icon: r.icon, deadline: r.deadline, added_on: r.added_on, removed_on: r.removed_on,
})

async function send(r: ItemRow): Promise<void> {
  const { error } = await supabase.from('energy_item').upsert(rowOf(r), { onConflict: 'user_id,id' })
  if (error) throw error
}

function readCache(): ItemRow[] | null {
  try { const v = JSON.parse(localStorage.getItem(CACHE) ?? 'null'); return Array.isArray(v) ? v : null } catch { return null }
}
function remember(rows: ItemRow[]) {
  try { localStorage.setItem(CACHE, JSON.stringify(rows)) } catch { /* storage full */ }
}
/** A row the server has accepted goes into the device copy. */
function rememberRow(r: ItemRow) {
  saveSeq++
  remember([...(readCache() ?? []).filter((x) => x.id !== r.id), rowOf(r)])
}

/** The row saveItem is waiting on: if the server refuses it during a flush, its message is thrown. */
const awaited = new Map<string, string | null>()
const log = createLog<ItemRow>(LOG, async (r) => { await send(r); rememberRow(r) }, isNetworkError, (r) => r.id,
  (r, message) => {
    const k = JSON.stringify(r)
    if (awaited.has(k)) awaited.set(k, message)
    else console.error(`energy item ${r.id}: ${message}`)
  })

/** Saved rows with the queued ones on top (newest wins). */
const withQueue = (rows: ItemRow[]): ItemRow[] => {
  const m = new Map(rows.map((r) => [r.id, r]))
  for (const r of log.entries()) m.set(r.id, r)
  return [...m.values()]
}

/** The items as this device knows them, at once and without the network. The built-in 7 before the first load. */
export function peekItems(): EnergyDef[] {
  return mergeItems(withQueue(readCache() ?? []))
}

let saveSeq = 0
/** All items (removed ones too, with their dates): built-in 7 with the user's changes, then the added ones. */
export async function listItems(): Promise<EnergyDef[]> {
  const saves = saveSeq
  try {
    const { data, error } = await supabase.from('energy_item').select(COLUMNS)
    if (error) throw error
    // A save that landed while this answer was on its way is newer than the answer.
    if (saves === saveSeq) remember(((data ?? []) as any[]).map((r) => rowOf({ ...r, removed_on: r.removed_on ?? null })))
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
  }
  return peekItems()
}

/** Saves one item (a new one, an edit, or a removal = removed_on set). Queued when offline. */
export async function saveItem(r: ItemRow): Promise<'saved' | 'queued'> {
  const row = rowOf(r)
  let result: 'saved' | 'queued' = 'saved'
  if ((typeof navigator !== 'undefined' && navigator.onLine === false) || log.size() > 0 || log.flushing()) {
    const k = JSON.stringify(row)
    awaited.set(k, null)
    try {
      log.append(row)
      if (navigator.onLine !== false) await log.flush()
      const refused = awaited.get(k)
      if (refused) throw new Error(refused)
    } finally {
      awaited.delete(k)
    }
    result = log.entries().some((x) => x.id === row.id) ? 'queued' : 'saved'
  } else {
    try {
      await send(row)
      rememberRow(row)
    } catch (e) {
      if (!isNetworkError(e)) throw new Error(messageOf(e))
      log.append(row)
      result = 'queued'
    }
  }
  changed()
  return result
}

/** The row to save for an item as it stands (a built-in one keeps its own id). */
export function rowFor(d: EnergyDef, addedOn: string): ItemRow {
  return { id: d.id, title: d.title, label: d.label, icon: d.icon, deadline: d.deadline, added_on: d.from ?? addedOn, removed_on: d.until }
}

export function flushItems(): Promise<number> { return log.flush() }
export const itemsPending = (): boolean => log.size() > 0
