import { listsChanged } from '../lists/events'

/** A failure to reach the server at all (as opposed to an answer from it). */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof TypeError) return true
  const msg = (e as { message?: unknown })?.message
  return typeof msg === 'string' && /failed to fetch|networkerror|network request failed|load failed/i.test(msg)
}

/**
 * A definite answer from the database that this data will never be accepted
 * (bad value, constraint, unknown column). Server faults (5xx, 429), an expired
 * token, a row-level-security denial and aborts are not refusals: retry later.
 */
export function isRefusal(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code
  if (typeof code !== 'string') return false
  if (code === '42501') return false
  return /^(22|23|42)[0-9A-Z]{3}$/.test(code) || /^PGRST[12]\d\d$/.test(code)
}

export function messageOf(e: unknown): string {
  const msg = (e as { message?: unknown })?.message
  return typeof msg === 'string' ? msg : String(e)
}

export type Outbox<T> = {
  put(id: string, item: T): void
  remove(id: string): void
  items(): Record<string, T>
  flush(): Promise<number>
  size(): number
}

/**
 * A localStorage queue of unsent saves, keyed by id (last write per id wins).
 * flush() sends one at a time, stops at the first network error, keeps (and logs) items the
 * server refuses, and drops an item only if it was not edited while being sent.
 */
export function createOutbox<T>(
  storageKey: string,
  send: (item: T) => Promise<void>,
  isNetErr: (e: unknown) => boolean,
): Outbox<T> {
  const read = (): Record<string, T> => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {} } catch { return {} }
  }
  const write = (box: Record<string, T>) => { localStorage.setItem(storageKey, JSON.stringify(box)) }
  let flushing: Promise<number> | null = null

  return {
    put(id, item) { const box = read(); box[id] = item; write(box) },
    remove(id) { const box = read(); if (id in box) { delete box[id]; write(box) } },
    items: read,
    size: () => Object.keys(read()).length,
    flush() {
      if (!flushing) {
        flushing = (async () => {
          let sent = 0
          for (const id of Object.keys(read())) {
            const item = read()[id]
            if (item === undefined) continue
            try {
              await send(item)
            } catch (e) {
              if (isNetErr(e)) break // still offline: keep the rest for later
              // Refused by the server: keep it so nothing is lost; the next save of that id replaces it.
              console.error(`${storageKey} ${id}: ${messageOf(e)}`)
              continue
            }
            const box = read()
            if (JSON.stringify(box[id]) === JSON.stringify(item)) { delete box[id]; write(box) }
            sent++
          }
          return sent
        })().finally(() => { flushing = null })
      }
      return flushing
    },
  }
}

export type Log<T> = {
  /** Adds an op at the end; if the last op has the same key it is replaced in place. Nothing else moves. */
  append(op: T): void
  entries(): T[]
  size(): number
  /** True while a flush is sending. */
  flushing(): boolean
  /** Sends FIFO, one at a time. Resolves with how many ops left the log as sent. */
  flush(): Promise<number>
}

/**
 * A localStorage log of unsent ops, replayed in the order they were made.
 * flush() stops at the first network error (keeps it and everything after); an op the server
 * refuses leaves the log and goes to onRefuse (by default console.error), then flushing goes on.
 * An op replaced in place while it was being sent stays, so its newer value is sent next.
 */
export function createLog<T>(
  storageKey: string,
  send: (op: T) => Promise<void>,
  isNetErr: (e: unknown) => boolean,
  keyOf: (op: T) => string,
  onRefuse: (op: T, message: string) => void = (op, message) => { console.error(`${storageKey} ${keyOf(op)}: ${message}`) },
): Log<T> {
  const read = (): T[] => {
    try { const v = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
  }
  const write = (log: T[]) => { localStorage.setItem(storageKey, JSON.stringify(log)) }
  /** Drops the first op if it is still the one that was sent. */
  const shiftIf = (op: T) => {
    const log = read()
    if (log.length && JSON.stringify(log[0]) === JSON.stringify(op)) { log.shift(); write(log) }
  }
  let current: Promise<number> | null = null

  return {
    append(op) {
      const log = read()
      if (log.length && keyOf(log[log.length - 1]) === keyOf(op)) log[log.length - 1] = op
      else log.push(op)
      write(log)
    },
    entries: read,
    size: () => read().length,
    flushing: () => current !== null,
    flush() {
      if (current) return current
      const run = (async () => {
        await null // `current` is set before the loop starts
        let sent = 0
        try {
          for (;;) {
            const op = read()[0]
            if (op === undefined) break
            try {
              await send(op)
            } catch (e) {
              if (isNetErr(e) || !isRefusal(e)) break // offline or a passing server fault: keep it and everything after
              shiftIf(op)
              onRefuse(op, messageOf(e))
              continue
            }
            shiftIf(op)
            sent++
          }
        } finally {
          current = null // in the same tick as the last read: an op appended later starts a new flush
        }
        return sent
      })()
      current = run
      return run
    },
  }
}

export type RefusalArea = 'groceries' | 'todos'
const MAX_REFUSALS = 20

/** Remembers a server's refusal of a queued op (its message word for word), newest 20 kept. */
export function recordRefusal(area: RefusalArea, message: string): void {
  const list = [...listRefusals(area), message].slice(-MAX_REFUSALS)
  try { localStorage.setItem(`refused:${area}`, JSON.stringify(list)) } catch { /* storage full */ }
  listsChanged()
}
export function listRefusals(area: RefusalArea): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(`refused:${area}`) ?? '[]')
    return Array.isArray(v) ? v.filter((m): m is string => typeof m === 'string') : []
  } catch { return [] }
}
export function clearRefusals(area: RefusalArea): void {
  localStorage.removeItem(`refused:${area}`)
}

const RETRY_MS = 30_000

/**
 * Flushes now, on every `online` event and whenever the app comes back to the front.
 * While anything is still pending after a flush, it tries again every 30 s. Returns a stop function.
 */
export function installSync(flushAll: () => Promise<unknown>, pending: () => boolean): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const run = async () => {
    if (timer) { clearTimeout(timer); timer = null }
    if (navigator.onLine !== false) await flushAll()
    if (!stopped && pending()) timer = setTimeout(() => { void run() }, RETRY_MS)
  }
  const onOnline = () => { void run() }
  const onVisible = () => { if (document.visibilityState === 'visible') void run() }
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  void run()
  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

export type WriteGuard<T> = {
  /** The saves being sent right now, oldest first. */
  flying(): T[]
  /** Call before a read. The returned function says whether a save overlapped it: its answer may predate that save. */
  mark(): () => boolean
  /** Runs one save and counts it as on its way until it settles. */
  track<R>(id: string, op: T, run: () => Promise<R>): Promise<R>
  /**
   * Runs a read. Resolves to its answer, or to null when a save overlapped it and the device has
   * its own copy to show instead. With no copy it asks once more, then takes what it gets.
   */
  fresh<A>(read: () => Promise<A>, hasCopy: () => boolean): Promise<A | null>
}

/**
 * Tracks saves on their way to the server, so a read that started before a save landed cannot
 * put the older state back on screen or into the copy saved on the device.
 */
export function createWriteGuard<T>(): WriteGuard<T> {
  const flying = new Map<string, T>()
  let epoch = 0 // moves when a save starts and when it settles
  const mark = () => { const at = epoch; return () => epoch !== at || flying.size > 0 }
  return {
    flying: () => [...flying.values()],
    mark,
    async track(id, op, run) {
      epoch++
      flying.delete(id) // back of the line: the newest save of an id is applied last
      flying.set(id, op)
      try {
        return await run()
      } finally {
        if (flying.get(id) === op) flying.delete(id)
        epoch++
      }
    },
    async fresh(read, hasCopy) {
      for (let again = false; ; again = true) {
        const overlapped = mark()
        const answer = await read()
        if (!overlapped()) return answer
        if (hasCopy()) return null
        if (again) return answer
      }
    },
  }
}
