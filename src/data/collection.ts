import { supabase } from './supabase'
import { createLog, isNetworkError, messageOf } from './outbox'

/**
 * One table of rows the app owns (client-made uuid ids), kept the same way as to-dos (phase 4):
 * a device copy shown at once, an ordered offline log replayed in the order things were done,
 * and a window event after every save so screens refresh. Used by friends and My card private lines (20.12).
 */
export type Row = { id: string }
export type Kept<T extends Row> = T & { queued?: true }
type Op<T> = { op: 'upsert'; row: T } | { op: 'delete'; id: string } | { op: 'patch'; id: string; fields: Partial<T> }

export type Collection<T extends Row> = {
  peek(): Kept<T>[] | null
  list(): Promise<Kept<T>[]>
  /** The server's rows (queued saves on top); throws instead of falling back to the device copy. */
  fresh(): Promise<Kept<T>[]>
  save(row: T): Promise<'saved' | 'queued'>
  remove(id: string): Promise<'saved' | 'queued'>
  /** Change only these columns of one row, so edits made elsewhere to other columns are kept. */
  patch(id: string, fields: Partial<T>): Promise<'saved' | 'queued'>
  /**
   * Change some columns, worked out from the row's latest copy here once every earlier save has landed (20.12):
   * a read-modify-write of a whole jsonb list never sends a list older than an edit still on its way.
   * `fn` returns null to send nothing; nothing is sent (null) when the row is gone.
   */
  patchWith(id: string, fn: (cur: Kept<T>) => Partial<T> | null): Promise<'saved' | 'queued' | null>
  flush(): Promise<number>
  pending(): boolean
  event: string
}

export function createCollection<T extends Row>(o: {
  table: string
  columns: string
  /** localStorage keys: cache:<name>, outbox:<name> */
  name: string
  /** window event fired after every save */
  event: string
  toItem: (r: any) => T
  /** the columns sent to the server (no UI-only fields) */
  toRow: (t: T) => T
  sort: (a: T, b: T) => number
  orderBy: string
}): Collection<T> {
  const CACHE = `cache:${o.name}`
  const LOG = `outbox:${o.name}`
  const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(o.event)) }

  async function send(item: Op<T>): Promise<void> {
    const { error } = item.op === 'upsert'
      ? await supabase.from(o.table).upsert(item.row, { onConflict: 'id' })
      : item.op === 'patch'
        ? await supabase.from(o.table).update(item.fields as never).eq('id', item.id)
        : await supabase.from(o.table).delete().eq('id', item.id)
    if (error) throw error
  }
  // A queued op is replaced by the next one with the same key: same row for upsert/delete, same row and columns for patch.
  const keyOf = (x: Op<T>) => (x.op === 'upsert' ? x.row.id : x.op === 'patch' ? `patch:${x.id}:${Object.keys(x.fields).sort().join(',')}` : x.id)

  const awaited = new Map<string, string | null>()
  const onRefuse = (x: Op<T>, message: string) => {
    const k = JSON.stringify(x)
    if (awaited.has(k)) awaited.set(k, message)
    else console.error(`${LOG} ${keyOf(x)}: ${message}`)
  }
  const log = createLog<Op<T>>(LOG, async (x) => { await send(x); rememberOp(x) }, isNetworkError, keyOf, onRefuse)

  // Rows are read through toItem, so a copy saved by an older version (fields it did not have yet) gets their defaults (review 20.12).
  const readCache = (): T[] => {
    try {
      const v = JSON.parse(localStorage.getItem(CACHE) ?? '[]')
      return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map(o.toItem) : []
    } catch { return [] }
  }
  const remember = (xs: T[]) => { try { localStorage.setItem(CACHE, JSON.stringify(xs)) } catch { /* storage full */ } }
  const hasCopy = () => { try { return localStorage.getItem(CACHE) !== null } catch { return false } }

  let loadSeq = 0
  let saveSeq = 0
  function rememberOp(x: Op<T>) {
    loadSeq++
    saveSeq++
    remember(apply(readCache(), [x], false))
  }
  function apply(xs: T[], ops: Op<T>[], mark: boolean): Kept<T>[] {
    const byId = new Map<string, Kept<T>>(xs.map((t) => [t.id, t]))
    for (const x of ops) {
      if (x.op === 'delete') byId.delete(x.id)
      // A queued patch is read like any row (review 20.12): one saved by an older app version may hold a value since removed.
      else if (x.op === 'patch') { const old = byId.get(x.id); if (old) { const row = o.toItem({ ...old, ...x.fields }); byId.set(x.id, mark ? { ...row, queued: true } : row) } }
      else { const row = o.toItem(x.row); byId.set(row.id, mark ? { ...row, queued: true } : row) }
    }
    return [...byId.values()]
  }
  const withQueue = (xs: T[]) => apply(xs, log.entries(), true).sort(o.sort)

  async function saveInOrder(item: Op<T>): Promise<'saved' | 'queued'> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { log.append(item); return 'queued' }
    if (log.size() > 0 || log.flushing()) {
      const k = JSON.stringify(item)
      awaited.set(k, null)
      try {
        log.append(item)
        await log.flush()
        const refused = awaited.get(k)
        if (refused) throw new Error(refused)
      } finally {
        awaited.delete(k)
      }
      return log.entries().some((x) => JSON.stringify(x) === k) ? 'queued' : 'saved'
    }
    try {
      await send(item)
    } catch (e) {
      if (!isNetworkError(e)) throw new Error(messageOf(e))
      log.append(item)
      return 'queued'
    }
    rememberOp(item)
    return 'saved'
  }
  // One save at a time per table: two quick actions on one row (Trash then Undo, two chip edits)
  // reach the server in the order made, never as parallel requests (review 20.12).
  let tail: Promise<unknown> = Promise.resolve()
  function saveOp(item: Op<T>): Promise<'saved' | 'queued'> {
    const run = tail.then(() => saveInOrder(item)).finally(changed)
    tail = run.catch(() => {})
    return run
  }
  function patchWith(id: string, fn: (cur: Kept<T>) => Partial<T> | null): Promise<'saved' | 'queued' | null> {
    const run = tail.then(() => {
      const cur = withQueue(readCache()).find((x) => x.id === id)
      const fields = cur ? fn(cur) : null
      return fields ? saveInOrder({ op: 'patch', id, fields }).finally(changed) : null
    })
    tail = run.catch(() => {})
    return run
  }

  return {
    event: o.event,
    peek: () => (hasCopy() ? withQueue(readCache()) : null),
    async list() {
      const mine = ++loadSeq
      const saves = saveSeq, hadCopy = hasCopy()
      let xs: T[]
      try {
        const { data, error } = await supabase.from(o.table).select(o.columns).order(o.orderBy, { ascending: true })
        if (error) throw error
        xs = ((data ?? []) as any[]).map(o.toItem)
        if (mine === loadSeq) remember(xs)
        if (saves !== saveSeq && hadCopy) xs = readCache()
      } catch (e) {
        if (!isNetworkError(e)) throw new Error(messageOf(e))
        xs = readCache()
      }
      return withQueue(xs)
    },
    async fresh() {
      const mine = ++loadSeq
      const { data, error } = await supabase.from(o.table).select(o.columns).order(o.orderBy, { ascending: true })
      if (error) throw new Error(messageOf(error))
      const xs = ((data ?? []) as any[]).map(o.toItem)
      if (mine === loadSeq) remember(xs)
      return withQueue(xs)
    },
    save: (row) => saveOp({ op: 'upsert', row: o.toRow(row) }),
    remove: (id) => saveOp({ op: 'delete', id }),
    patch: (id, fields) => saveOp({ op: 'patch', id, fields }),
    patchWith,
    flush: () => log.flush(),
    pending: () => log.size() > 0,
  }
}
