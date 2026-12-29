import { supabase } from './supabase'
import { clearRefusals, createLog, isNetworkError, listRefusals, messageOf, recordRefusal } from './outbox'
import { listsChanged } from '../lists/events'
import { dueWithin7 } from '../lists/todos'
import { isExpired } from '../lists/archive'

/** Movie and Book merged into 'Recommendation'. */
export type TodoCategory = 'Task' | 'Recommendation'

/** 29.12: this list was removed from the app. Its rows stay in the database; the app never shows or rewrites them. */
const RETIRED = 'Partner'
const inUse = (r: { category?: unknown }): boolean => r?.category !== RETIRED

/** Old rows may still say Movie or Book (now Recommendation). */
const category = (c: unknown): TodoCategory =>
  c === 'Task' ? c : 'Recommendation'
export type Todo = {
  id: string
  title: string
  category: TodoCategory
  /** yyyy-mm-dd (Bucharest) or null. Any list can carry a date (27.12, was: tasks only). */
  due: string | null
  done: boolean
  done_at: string | null
  created_at: string
  /** The friend it is from or for (20.12); null = nobody. */
  friend_id: string | null
  queued?: true
}
type Row = Omit<Todo, 'queued'>
type Op = { op: 'upsert'; todo: Row } | { op: 'delete'; id: string }

const CACHE = 'cache:todos'
const LOG = 'outbox:todos'
const COLUMNS = 'id,title,category,due,done,done_at,created_at,friend_id'

const row = (t: Todo): Row => ({
  id: t.id, title: t.title, category: t.category, due: t.due, done: t.done, done_at: t.done_at, created_at: t.created_at, friend_id: t.friend_id ?? null,
})

async function send(item: Op): Promise<void> {
  const { error } = item.op === 'upsert'
    // A change queued before 20.12 may still say Movie or Book, which the database no longer takes.
    ? await supabase.from('todo').upsert({ ...item.todo, category: inUse(item.todo) ? category(item.todo.category) : RETIRED }, { onConflict: 'id' })
    : await supabase.from('todo').delete().eq('id', item.id)
  if (error) throw error
}

const keyOf = (o: Op): string => (o.op === 'upsert' ? o.todo.id : o.id)

/** The old outbox kept one op per to-do id ({ id: op }); turn it into the ordered log, in insertion order. */
function migrate() {
  try {
    const old = JSON.parse(localStorage.getItem(LOG) ?? 'null')
    if (!old || typeof old !== 'object' || Array.isArray(old)) return
    const ops = Object.values(old) as Op[]
    localStorage.removeItem(LOG)
    for (const o of ops) log.append(o)
  } catch { /* unreadable: leave it */ }
}

/** The op saveOp is waiting on, if the server refuses it during a flush: its message is thrown, not stored. */
const awaited = new Map<string, string | null>()
function onRefuse(o: Op, message: string) {
  const k = JSON.stringify(o)
  if (awaited.has(k)) awaited.set(k, message)
  else recordRefusal('todos', message)
}

/** A sent op also lands in the cache, so the cache never lags behind the server. */
async function sendAndRemember(o: Op): Promise<void> {
  await send(o)
  rememberOp(o)
}

const log = createLog<Op>(LOG, sendAndRemember, isNetworkError, keyOf, onRefuse)
migrate()

/**
 * 20.12 archive: a to-do ticked over 30 days ago is gone. The server deletes it at night (migration 0017);
 * until then the device hides it and leaves it out of its saved copy. No delete op is sent, so no lists:changed loop.
 */
const live = (todos: Todo[], now = new Date()): Todo[] => todos.filter((t) => !(t.done && t.done_at && isExpired(t.done_at, now)))

function readCache(): Todo[] {
  // A copy saved before 20.12 may still say Movie or Book.
  try { const v = JSON.parse(localStorage.getItem(CACHE) ?? '[]'); return Array.isArray(v) ? live(v.filter(inUse).map(toTodo)) : [] } catch { return [] }
}
function remember(todos: Todo[]) {
  try { localStorage.setItem(CACHE, JSON.stringify(live(todos))) } catch { /* storage full */ }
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

const toTodo = (r: any): Todo => ({
  id: r.id, title: r.title, category: category(r.category), due: r.due ?? null, done: !!r.done, done_at: r.done_at ?? null, created_at: r.created_at, friend_id: r.friend_id ?? null,
})

/** Ops applied in the order they were made: adds and edits shown (`mark` flags them queued), deletes hidden. */
function apply(todos: Todo[], ops: Op[], mark: boolean): Todo[] {
  const byId = new Map(todos.map((t) => [t.id, t]))
  for (const o of ops) {
    if (o.op === 'delete') byId.delete(o.id)
    else if (!inUse(o.todo)) byId.delete(o.todo.id) // saved before the list was removed: still sent, never shown
    else { const t = { ...o.todo, category: category(o.todo.category) }; byId.set(t.id, mark ? { ...t, queued: true } : t) }
  }
  return [...byId.values()]
}

/** Newest first, as the server lists them, so a to-do still queued does not drop to the end. */
const withQueue = (todos: Todo[]): Todo[] =>
  live(apply(todos, log.entries(), true)).sort((a, b) => b.created_at.localeCompare(a.created_at))

/** The to-dos as this device knows them, at once and without the network. Null when never loaded here. */
export function peekTodos(): Todo[] | null {
  return hasCopy() ? withQueue(readCache()) : null
}

/** All to-dos: open ones and the archive (ticked within 30 days; older ones are left out, 20.12). */
export async function listTodos(): Promise<Todo[]> {
  const mine = ++loadSeq
  const saves = saveSeq, hadCopy = hasCopy()
  let todos: Todo[]
  try {
    const { data, error } = await supabase.from('todo').select(COLUMNS).order('created_at', { ascending: false })
    if (error) throw error
    todos = ((data ?? []) as any[]).filter(inUse).map(toTodo)
    if (mine === loadSeq) remember(todos)
    // A save landed while this answer was on its way: the device copy is the newer one.
    if (saves !== saveSeq && hadCopy) todos = readCache()
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    todos = readCache()
  }
  return withQueue(todos)
}

/**
 * Saves after anything still queued (so replay order = order of actions). Nothing queued and no
 * flush running: sent directly, queued on a network error. A server refusal rejects with its message word for word.
 */
async function saveOp(item: Op): Promise<'saved' | 'queued'> {
  const result = await saveInOrder(item)
  listsChanged()
  return result
}

async function saveInOrder(item: Op): Promise<'saved' | 'queued'> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    log.append(item)
    return 'queued'
  }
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
    return log.entries().some((o) => JSON.stringify(o) === k) ? 'queued' : 'saved'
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

export function saveTodo(t: Todo): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'upsert', todo: row(t) })
}

export function deleteTodo(id: string): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'delete', id })
}

/** Open to-dos due within 7 days, late included. */
export async function todoBadge(today: string): Promise<number> {
  return dueWithin7(await listTodos(), today).length
}

export function flushTodos(): Promise<number> {
  return log.flush()
}
export const todosPending = (): boolean => log.size() > 0

/** Server refusals of queued to-do saves, word for word, oldest first. */
export function todoRefusals(): string[] { return listRefusals('todos') }
export function clearTodoRefusals(): void { clearRefusals('todos') }
