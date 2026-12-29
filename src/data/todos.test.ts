import { vi } from 'vitest'
import { LISTS_CHANGED } from '../lists/events'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const load = () => import('./todos')
// Made-up to-do.
const task = {
  id: '00000000-0000-4000-8000-0000000000t1', title: 'Test call', category: 'Task' as const, due: '2026-12-21',
  done: false, done_at: null, created_at: '2026-12-19T10:00:00.000Z', friend_id: null,
}
const ups = () => fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  setOnline(true)
})
afterEach(() => fake.v?.reset())

test('offline add survives reload, sends once', async () => {
  setOnline(false)
  expect(await (await load()).saveTodo(task)).toBe('queued')
  vi.resetModules()
  setOnline(true)
  const { flushTodos, todosPending } = await load()
  expect(todosPending()).toBe(true)
  expect(await flushTodos()).toBe(1)
  expect(await flushTodos()).toBe(0)
  expect(todosPending()).toBe(false)
  expect(ups()).toHaveLength(1)
  expect(ups()[0].table).toBe('todo')
  expect(fake.v.op(ups()[0], 'upsert')).toEqual([task, { onConflict: 'id' }])
})

test('toggle twice offline sends the last state', async () => {
  setOnline(false)
  const m = await load()
  await m.saveTodo({ ...task, done: true, done_at: '2026-12-19T11:00:00.000Z' })
  await m.saveTodo({ ...task, done: false, done_at: null })
  setOnline(true)
  expect(await m.flushTodos()).toBe(1)
  expect(ups()).toHaveLength(1)
  expect(fake.v.op(ups()[0], 'upsert')?.[0]).toMatchObject({ done: false, done_at: null })
})

test('queued add shows in listTodos; queued delete hides', async () => {
  const other = { ...task, id: '00000000-0000-4000-8000-0000000000t2', title: 'Test film', category: 'Recommendation' as const, due: null }
  setOnline(false)
  const m = await load()
  await m.saveTodo(task)
  await m.deleteTodo(other.id)
  fake.v.answer({ data: [other], error: null })
  setOnline(true)
  expect(await m.listTodos()).toEqual([{ ...task, queued: true }])
})

test('listTodos falls back to the cache when offline', async () => {
  fake.v.answer({ data: [task], error: null })
  const m = await load()
  expect(await m.listTodos()).toEqual([task])
  fake.v.fail(new TypeError('Failed to fetch'))
  expect(await m.listTodos()).toEqual([task])
})

test('delete sends one delete by id', async () => {
  const { deleteTodo } = await load()
  expect(await deleteTodo(task.id)).toBe('saved')
  const dels = fake.v.calls.filter((c: any) => fake.v.op(c, 'delete'))
  expect(dels).toHaveLength(1)
  expect(fake.v.op(dels[0], 'eq')).toEqual(['id', task.id])
})

test('every save fires lists:changed', async () => {
  const seen = vi.fn()
  window.addEventListener(LISTS_CHANGED, seen)
  const m = await load()
  await m.saveTodo(task)
  setOnline(false)
  await m.saveTodo(task)
  await m.deleteTodo(task.id)
  window.removeEventListener(LISTS_CHANGED, seen)
  expect(seen).toHaveBeenCalledTimes(3)
})

test('server error message is returned verbatim', async () => {
  fake.v.answer({ data: null, error: { message: 'new row for relation "todo" violates check constraint "todo_title_check"' } })
  const { saveTodo } = await load()
  await expect(saveTodo({ ...task, title: '' })).rejects.toThrow(/^new row for relation "todo" violates check constraint "todo_title_check"$/)
})

test('todoBadge counts open tasks due within 7 days', async () => {
  fake.v.answer({ data: [task, { ...task, id: 'x', due: '2026-12-30' }, { ...task, id: 'y', due: '2026-12-01' }], error: null })
  const { todoBadge } = await load()
  expect(await todoBadge('2026-12-19')).toBe(2)
})

// --- saved copy first ---

const filmA = { ...task, id: '00000000-0000-4000-8000-0000000000t3', title: 'Film A', category: 'Recommendation' as const, due: null, created_at: '2026-12-18T10:00:00.000Z', friend_id: null }

test('peekTodos is null before any load', async () => {
  expect((await load()).peekTodos()).toBeNull()
})

test('peekTodos returns the last loaded list', async () => {
  fake.v.answer({ data: [task], error: null })
  await (await load()).listTodos()
  vi.resetModules() // the app is opened again
  expect((await load()).peekTodos()).toEqual([task])
})

test('peekTodos applies queued saves', async () => {
  fake.v.answer({ data: [], error: null })
  const m = await load()
  await m.listTodos()
  setOnline(false)
  await m.saveTodo(task)
  expect(m.peekTodos()).toEqual([{ ...task, queued: true }])
})

test('an answer older than a saved to-do is dropped', async () => {
  fake.v.answer({ data: [task, filmA], error: null })
  const m = await load()
  await m.listTodos()
  let release!: (v: unknown) => void
  fake.v.answer(new Promise((r) => { release = r }))
  const reading = m.listTodos()
  const done = { ...filmA, done: true, done_at: '2026-12-19T11:00:00.000Z' }
  await m.saveTodo(done)
  release({ data: [task, filmA], error: null })
  expect(await reading).toEqual([task, done])
  expect(m.peekTodos()).toEqual([task, done])
})

test('a deleted to-do does not come back from an older answer', async () => {
  fake.v.answer({ data: [task, filmA], error: null })
  const m = await load()
  await m.listTodos()
  let release!: (v: unknown) => void
  fake.v.answer(new Promise((r) => { release = r }))
  const reading = m.listTodos()
  await m.deleteTodo(filmA.id)
  release({ data: [task, filmA], error: null })
  expect(await reading).toEqual([task])
  expect(m.peekTodos()).toEqual([task])
})

test('a new to-do keeps the newest-first order: queued, on its way and saved', async () => {
  fake.v.answer({ data: [filmA], error: null })
  const m = await load()
  await m.listTodos()
  await m.saveTodo(task) // created a day after the filmA
  expect(m.peekTodos()!.map((t) => t.title)).toEqual(['Test call', 'Film A'])
  setOnline(false)
  const later = { ...task, id: '00000000-0000-4000-8000-0000000000t4', title: 'Test later', created_at: '2026-12-19T12:00:00.000Z', friend_id: null }
  await m.saveTodo(later)
  expect(m.peekTodos()!.map((t) => t.title)).toEqual(['Test later', 'Test call', 'Film A'])
})

test('a queued to-do sent later is in the saved copy', async () => {
  fake.v.answer({ data: [], error: null })
  const m = await load()
  await m.listTodos()
  setOnline(false)
  await m.saveTodo(task)
  setOnline(true)
  expect(await m.flushTodos()).toBe(1)
  expect(m.peekTodos()).toEqual([task])
})

// ---- Phase 4 review fixes: ordered log, guarded cache, refusals ----
const tick = () => new Promise((r) => setTimeout(r, 0))
function deferred() {
  let release!: (v: unknown) => void
  const p = new Promise((r) => { release = r })
  return { p, release }
}
const film = { ...task, id: '00000000-0000-4000-8000-0000000000t2', title: 'Test film', category: 'Recommendation' as const, due: null }

test('todos: online save after queued ones replays in action order', async () => {
  setOnline(false)
  const m = await load()
  await m.saveTodo(task)
  setOnline(true)
  expect(await m.saveTodo(film)).toBe('saved')
  expect(ups().map((c: any) => fake.v.op(c, 'upsert')[0].id)).toEqual([task.id, film.id])
  expect(m.todosPending()).toBe(false)
})

test('todos: online save waits for a running flush of the same to-do', async () => {
  setOnline(false)
  const m = await load()
  await m.saveTodo({ ...task, done: true, done_at: '2026-12-19T11:00:00.000Z' })
  setOnline(true)
  const slow = deferred()
  fake.v.answer(slow.p)
  const flushing = m.flushTodos()
  await tick() // the queued tick is on its way
  const save = m.saveTodo({ ...task, done: false, done_at: null })
  await tick()
  expect(ups()).toHaveLength(1)
  slow.release({ data: null, error: null })
  expect(await save).toBe('saved')
  await flushing
  expect(ups().map((c: any) => fake.v.op(c, 'upsert')[0].done)).toEqual([true, false])
})

test('todos: stale load cannot overwrite a newer cache', async () => {
  const m = await load()
  const slow = deferred()
  fake.v.answer(slow.p) // first load answers late
  fake.v.answer({ data: [{ ...task, title: 'Test call (newer)' }], error: null })
  const first = m.listTodos()
  const second = m.listTodos()
  await second
  slow.release({ data: [task], error: null })
  await first
  fake.v.fail(new TypeError('Failed to fetch'))
  expect((await m.listTodos()).map((t) => t.title)).toEqual(['Test call (newer)'])
})

test('todos: direct save updates the cache', async () => {
  fake.v.answer({ data: [task], error: null })
  const m = await load()
  await m.listTodos()
  expect(await m.saveTodo({ ...task, title: 'Test call renamed' })).toBe('saved')
  expect(await m.deleteTodo('00000000-0000-4000-8000-0000000000zz')).toBe('saved')
  fake.v.fail(new TypeError('Failed to fetch'))
  expect(await m.listTodos()).toEqual([{ ...task, title: 'Test call renamed' }])
})

test('todos: refused op is dropped and its message recorded', async () => {
  setOnline(false)
  const m = await load()
  await m.saveTodo({ ...task, title: '' })
  setOnline(true)
  const msg = 'new row for relation "todo" violates check constraint "todo_title_check"'
  fake.v.answer({ data: null, error: { message: msg, code: "23514" } })
  const seen = vi.fn()
  window.addEventListener(LISTS_CHANGED, seen)
  expect(await m.flushTodos()).toBe(0)
  window.removeEventListener(LISTS_CHANGED, seen)
  expect(seen).toHaveBeenCalled()
  expect(m.todosPending()).toBe(false)
  expect(m.todoRefusals()).toEqual([msg])
  fake.v.answer({ data: [], error: null })
  expect(await m.listTodos()).toEqual([]) // no longer shown on this device
  m.clearTodoRefusals()
  expect(m.todoRefusals()).toEqual([])
})

test('todos: old keyed outbox is migrated in order', async () => {
  localStorage.setItem('outbox:todos', JSON.stringify({
    [film.id]: { op: 'upsert', todo: film },
    [task.id]: { op: 'delete', id: task.id },
  }))
  const m = await load()
  expect(m.todosPending()).toBe(true)
  expect(Array.isArray(JSON.parse(localStorage.getItem('outbox:todos')!))).toBe(true)
  expect(await m.flushTodos()).toBe(2)
  expect(fake.v.calls.map((c: any) => (fake.v.op(c, 'upsert') ? 'upsert' : 'delete'))).toEqual(['upsert', 'delete'])
  expect(m.todosPending()).toBe(false)
})

test('20.12: Movie and Book saved before the merge read and send as Recommendation', async () => {
  const film = { ...task, id: '00000000-0000-4000-8000-0000000000f1', category: 'Movie' }
  localStorage.setItem('cache:todos', JSON.stringify([film]))
  localStorage.setItem('outbox:todos', JSON.stringify([{ op: 'upsert', todo: { ...film, id: '00000000-0000-4000-8000-0000000000b1', category: 'Book' } }]))
  const m = await load()
  expect(m.peekTodos()?.map((t) => t.category)).toEqual(['Recommendation', 'Recommendation'])
  fake.v.answer({ data: [], error: null })
  await m.flushTodos()
  expect(fake.v.op(ups()[0], 'upsert')?.[0]).toMatchObject({ category: 'Recommendation' })
})

test('20.12 archive: a to-do ticked over 30 days ago is hidden and left out of the saved copy; nothing is sent, no lists:changed', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
  try {
    const old = { ...task, id: '00000000-0000-4000-8000-0000000000t3', done: true, done_at: '2026-11-20T11:00:00.000Z' } // 30 d 1 h ago
    const edge = { ...task, id: '00000000-0000-4000-8000-0000000000t4', done: true, done_at: '2026-11-20T13:00:00.000Z' } // 29 d 23 h ago
    const fired = vi.fn()
    window.addEventListener(LISTS_CHANGED, fired)
    fake.v.answer({ data: [task, old, edge], error: null })
    const m = await load()
    const ids = (xs: { id: string }[] | null) => (xs ?? []).map((t) => t.id)
    expect(ids(await m.listTodos())).toEqual([task.id, edge.id])
    expect(ids(JSON.parse(localStorage.getItem('cache:todos')!))).toEqual([task.id, edge.id])
    expect(ids(m.peekTodos())).toEqual([task.id, edge.id])
    expect(fake.v.calls.filter((c: any) => fake.v.op(c, 'delete'))).toHaveLength(0)
    expect(fired).not.toHaveBeenCalled()
    window.removeEventListener(LISTS_CHANGED, fired)
    // A device copy saved earlier, or an offline save of the old row, does not bring it back.
    localStorage.setItem('cache:todos', JSON.stringify([task, old]))
    expect(ids(m.peekTodos())).toEqual([task.id])
    setOnline(false)
    await m.saveTodo(old)
    expect(ids(m.peekTodos())).toEqual([task.id])
  } finally {
    vi.useRealTimers()
  }
})

test('29.12: rows of the removed partner list are never shown nor saved on the device; one still queued is sent unchanged', async () => {
  const r = (id: string, category: string) => ({ id, title: `Test ${id}`, category, due: null, done: false, done_at: null, created_at: '2026-12-19T10:00:00Z', friend_id: null })
  localStorage.setItem('cache:todos', JSON.stringify([r('old', 'Partner'), r('t', 'Task')]))
  localStorage.setItem('outbox:todos', JSON.stringify([{ op: 'upsert', todo: r('q', 'Partner') }]))
  const m = await load()
  fake.v.answer({ data: [r('srv', 'Partner'), r('t', 'Task')], error: null })
  expect(m.peekTodos()!.map((t) => t.id)).toEqual(['t'])
  expect((await m.listTodos()).map((t) => t.id)).toEqual(['t'])
  fake.v.answer({ data: [], error: null })
  await m.flushTodos()
  expect(JSON.stringify(ups())).toContain('"category":"Partner"')
  expect(localStorage.getItem('cache:todos')).not.toContain('Partner')
})
