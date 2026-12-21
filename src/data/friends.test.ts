import { vi } from 'vitest'
import { friend } from '../test/friendFixture'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const ups = (table: string) => fake.v.calls.filter((c: any) => c.table === table && fake.v.op(c, 'upsert'))
const updates = (table: string) => fake.v.calls.filter((c: any) => c.table === table && fake.v.op(c, 'update'))

beforeEach(() => { vi.resetModules(); localStorage.clear(); setOnline(true) })
afterEach(() => fake.v?.reset())

test('a birthday 7 days ahead becomes one task linked to the friend, once a year', async () => {
  const soon = friend({ name: 'Test Ana Pop (Ani)', nickname: 'Ani', birth_day: 27, birth_month: 12 })
  const later = friend({ birth_day: 10, birth_month: 3 })
  const { runBirthdays } = await import('./friends')
  const { birthdayTodoId } = await import('../friends/friends')
  fake.v.answer({ data: [soon, later], error: null })
  expect(await runBirthdays('2026-12-20', new Date('2026-12-20T08:00:00Z'))).toBe(1)
  const [todo] = ups('todo')
  expect(fake.v.op(todo, 'upsert')[0]).toMatchObject({
    id: birthdayTodoId(soon.id, 2026), title: "Test Ana Pop's birthday", category: 'Task', due: '2026-12-27', friend_id: soon.id, done: false,
  })
  // Only the mark is written, never the whole (maybe older) row.
  expect(ups('friend')).toHaveLength(0)
  expect(fake.v.op(updates('friend')[0], 'update')).toEqual([{ bday_task_year: 2026 }])
  expect(fake.v.op(updates('friend')[0], 'eq')).toEqual(['id', soon.id])
  // Second run the same day: the friend is marked for 2026, nothing new.
  expect(await runBirthdays('2026-12-21')).toBe(0)
  expect(ups('todo')).toHaveLength(1)
})

test('a failing friends load never throws', async () => {
  const { runBirthdays } = await import('./friends')
  fake.v.answer({ data: null, error: { message: 'boom' } })
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await runBirthdays('2026-12-20')).toBe(0)
  err.mockRestore()
})

test('offline or server down: nothing is written from the old device copy (review 20.12)', async () => {
  const { runBirthdays } = await import('./friends')
  localStorage.setItem('cache:friends', JSON.stringify([friend({ birth_day: 22, birth_month: 12 })]))
  setOnline(false)
  expect(await runBirthdays('2026-12-20')).toBe(0)
  setOnline(true)
  fake.v.fail(new TypeError('Failed to fetch'))
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await runBirthdays('2026-12-20')).toBe(0)
  err.mockRestore()
  expect(ups('friend')).toHaveLength(0)
  expect(ups('todo')).toHaveLength(0)
})

test('a birthday to-do that already exists (maybe ticked) is not sent again; the friend is still marked', async () => {
  const f = friend({ birth_day: 22, birth_month: 12 })
  const { runBirthdays } = await import('./friends')
  const { birthdayTodoId } = await import('../friends/friends')
  fake.v.answer({ data: [f], error: null })
  fake.v.answer({ data: [{ id: birthdayTodoId(f.id, 2026) }], error: null })
  expect(await runBirthdays('2026-12-20')).toBe(0)
  expect(ups('todo')).toHaveLength(0)
  expect(fake.v.op(updates('friend')[0], 'update')).toEqual([{ bday_task_year: 2026 }])
})

test('friends with unsent changes are left for the next run', async () => {
  const f = friend({ birth_day: 22, birth_month: 12 })
  const { runBirthdays, saveFriend } = await import('./friends')
  setOnline(false)
  await saveFriend({ ...f, notes: 'Test edit' })
  setOnline(true)
  fake.v.answer({ data: [f], error: null })
  // fresh() re-reads the server; the queued edit sits on top and marks the row.
  expect(await runBirthdays('2026-12-20')).toBe(0)
  expect(ups('todo')).toHaveLength(0)
})

test('the server cannot say which birthday to-dos exist: nothing is written', async () => {
  const { runBirthdays } = await import('./friends')
  fake.v.answer({ data: [friend({ birth_day: 22, birth_month: 12 })], error: null })
  fake.v.fail(new TypeError('Failed to fetch'))
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await runBirthdays('2026-12-20')).toBe(0)
  err.mockRestore()
  expect(ups('todo')).toHaveLength(0)
  expect(updates('friend')).toHaveLength(0)
})

test('column-only changes: queued offline, shown at once, two columns both kept, sent as updates', async () => {
  const f = friend({ likes: ['Tea'] })
  const { patchFriend, peekFriends, flushFriends } = await import('./friends')
  localStorage.setItem('cache:friends', JSON.stringify([f]))
  setOnline(false)
  await patchFriend(f.id, { likes: ['Tea', 'Jazz'] })
  await patchFriend(f.id, { dislikes: ['Noise'] })
  await patchFriend(f.id, { likes: ['Tea', 'Jazz', 'Chess'] })
  expect(peekFriends()![0]).toMatchObject({ likes: ['Tea', 'Jazz', 'Chess'], dislikes: ['Noise'], queued: true })
  setOnline(true)
  await flushFriends()
  // Sent in the order made; the last likes change wins.
  expect(updates('friend').map((c: any) => fake.v.op(c, 'update')[0])).toEqual([
    { likes: ['Tea', 'Jazz'] }, { dislikes: ['Noise'] }, { likes: ['Tea', 'Jazz', 'Chess'] },
  ])
  expect(peekFriends()![0]).toMatchObject({ likes: ['Tea', 'Jazz', 'Chess'], dislikes: ['Noise'] })
  expect(peekFriends()![0].queued).toBeUndefined()
})

test('saves on one table go one at a time, in order: Undo never races the delete (review 20.12)', async () => {
  const f = friend()
  const { saveFriend, deleteFriend } = await import('./friends')
  const seen: string[] = []
  let release!: () => void
  const orig = fake.v.supabase.from.getMockImplementation()
  fake.v.supabase.from.mockImplementationOnce((t: string) => {
    const b = orig(t)
    seen.push('delete-start')
    return new Proxy(b, { get(target: any, p: string) {
      if (p === 'then') return (ok: any, bad: any) => new Promise<void>((r) => { release = r }).then(() => { seen.push('delete-end'); return target.then(ok, bad) })
      return (...a: unknown[]) => { target[p](...a); return new Proxy(b, this as any) }
    } })
  })
  const del = deleteFriend(f.id)
  const undo = saveFriend(f)
  await new Promise((r) => setTimeout(r, 0))
  expect(fake.v.calls.length).toBe(1) // the Undo save waits
  release()
  await del
  await undo
  expect(fake.v.calls.map((c: any) => (fake.v.op(c, 'delete') ? 'delete' : 'upsert'))).toEqual(['delete', 'upsert'])
  expect(seen).toEqual(['delete-start', 'delete-end'])
})

// 20.12: special dates, details, times together.
const sd = (key: string, day: number, month: number, p: Record<string, unknown> = {}) => ({ key, label: 'Test anniversary', day, month, year: null, task_year: null, ...p })

test('20.12 archive: a ticked birthday / special-date to-do deleted for good is not made again the same year (year marks)', async () => {
  const f = friend({ birth_day: 22, birth_month: 12, bday_task_year: 2026, special_dates: [sd('c0de', 23, 12, { task_year: 2026 })] })
  const { runBirthdays } = await import('./friends')
  fake.v.answer({ data: [f], error: null })
  fake.v.answer({ data: [], error: null }) // the server holds no to-do rows for them any more
  expect(await runBirthdays('2026-12-20')).toBe(0)
  expect(ups('todo')).toHaveLength(0)
  expect(updates('friend')).toHaveLength(0)
})

test('a special date 7 days ahead becomes one task "<label> · <first name>" linked to the friend, once a year', async () => {
  const other = sd('0b0b', 10, 3)
  const f = friend({ name: 'Test Ana Pop', special_dates: [sd('a1b2', 27, 12, { label: 'First date' }), other] })
  const { runBirthdays } = await import('./friends')
  const { specialTodoId, isSpecialDateTodo } = await import('../friends/friends')
  fake.v.answer({ data: [f], error: null })
  expect(await runBirthdays('2026-12-20', new Date('2026-12-20T08:00:00Z'))).toBe(1)
  const sent = fake.v.op(ups('todo')[0], 'upsert')[0]
  expect(sent).toMatchObject({
    id: specialTodoId(f.id, 'a1b2', '2026-12-27'), title: 'First date · Test', category: 'Task', due: '2026-12-27', friend_id: f.id, done: false,
  })
  expect(isSpecialDateTodo(sent)).toBe(true)
  // Only the special_dates column is written, the other date untouched.
  expect(ups('friend')).toHaveLength(0)
  expect(fake.v.op(updates('friend')[0], 'update')).toEqual([{ special_dates: [{ ...sd('a1b2', 27, 12, { label: 'First date' }), task_year: 2026 }, other] }])
  expect(fake.v.op(updates('friend')[0], 'eq')).toEqual(['id', f.id])
  // The query asked the server for that id.
  const asked = fake.v.calls.filter((c: any) => c.table === 'todo' && fake.v.op(c, 'in'))
  expect(fake.v.op(asked[0], 'in')).toEqual(['id', [specialTodoId(f.id, 'a1b2', '2026-12-27')]])
  // Next run: the device copy is marked, and the server now says so too.
  fake.v.answer({ data: [{ ...f, special_dates: [{ ...f.special_dates[0], task_year: 2026 }, other] }], error: null })
  expect(await runBirthdays('2026-12-21')).toBe(0)
  expect(ups('todo')).toHaveLength(1)
})

test('birthday and two special dates of one friend in one run: three tasks, each mark kept', async () => {
  const f = friend({ name: 'Test Mihai', birth_day: 22, birth_month: 12, special_dates: [sd('aaaa', 23, 12), sd('bbbb', 24, 12, { label: 'Name day' })] })
  const { runBirthdays } = await import('./friends')
  const { birthdayTodoId, specialTodoId } = await import('../friends/friends')
  fake.v.answer({ data: [f], error: null })
  expect(await runBirthdays('2026-12-20')).toBe(3)
  expect(ups('todo').map((c: any) => fake.v.op(c, 'upsert')[0].id)).toEqual([
    birthdayTodoId(f.id, 2026), specialTodoId(f.id, 'aaaa', '2026-12-23'), specialTodoId(f.id, 'bbbb', '2026-12-24'),
  ])
  expect(updates('friend').map((c: any) => fake.v.op(c, 'update')[0])).toEqual([
    { bday_task_year: 2026 },
    { special_dates: [{ ...f.special_dates[0], task_year: 2026 }, f.special_dates[1]] },
    { special_dates: [{ ...f.special_dates[0], task_year: 2026 }, { ...f.special_dates[1], task_year: 2026 }] },
  ])
})

test('a special-date to-do that already exists is not sent again; the friend is still marked', async () => {
  const f = friend({ special_dates: [sd('c0de', 22, 12)] })
  const { runBirthdays } = await import('./friends')
  const { specialTodoId } = await import('../friends/friends')
  fake.v.answer({ data: [f], error: null })
  fake.v.answer({ data: [{ id: specialTodoId(f.id, 'c0de', '2026-12-22') }], error: null })
  expect(await runBirthdays('2026-12-20')).toBe(0)
  expect(ups('todo')).toHaveLength(0)
  expect(fake.v.op(updates('friend')[0], 'update')).toEqual([{ special_dates: [{ ...f.special_dates[0], task_year: 2026 }] }])
})

test('special dates: unsent friend changes skipped; the server cannot say which to-dos exist: nothing written', async () => {
  const f = friend({ special_dates: [sd('c0de', 22, 12)] })
  const { runBirthdays, saveFriend } = await import('./friends')
  setOnline(false)
  await saveFriend({ ...f, notes: 'Test edit' })
  setOnline(true)
  fake.v.answer({ data: [f], error: null })
  expect(await runBirthdays('2026-12-20')).toBe(0)
  expect(ups('todo')).toHaveLength(0)

  localStorage.clear()
  fake.v.reset()
  vi.resetModules()
  const again = await import('./friends')
  fake.v.answer({ data: [f], error: null })
  fake.v.fail(new TypeError('Failed to fetch'))
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await again.runBirthdays('2026-12-20')).toBe(0)
  err.mockRestore()
  expect(ups('todo')).toHaveLength(0)
  expect(updates('friend')).toHaveLength(0)
})

test('rows are read defensively: junk lists become [], malformed entries dropped, repeated keys dropped', async () => {
  const { toFriend, newFriend } = await import('./friends')
  const base = { id: 'x', name: 'Test Person', created_at: '2026-12-01T10:00:00.000Z' }
  expect(toFriend({ ...base, details: 'oops', special_dates: { a: 1 }, moments: null, together_since: 'soon' })).toMatchObject({
    details: [], special_dates: [], moments: [], together_since: null,
  })
  expect(toFriend(base)).toMatchObject({ details: [], special_dates: [], moments: [], together_since: null })
  const r = toFriend({
    ...base, together_since: '2026-09-01',
    details: [{ section: 'Favourites', label: 'Tea', value: 'Green\nno sugar' }, { section: 'X', label: 3, value: 'y' }, null, 'line'],
    special_dates: [
      sd('a1b2', 12, 5, { year: 2024, task_year: 2026 }),
      sd('a1b2', 1, 1), // repeated key
      sd('ZZZZ', 1, 1), // not hex
      sd('0c0c', 32, 1), // no such day
      sd('0d0d', 1, 13), // no such month
      sd('0a0a', 31, 4), // 31 Apr does not exist (review 20.12)
      sd('0a0b', 30, 2), // nor 30 Feb
      sd('0a0c', 29, 2, { year: 2023 }), // 29 Feb in a year that has none
      sd('0a0d', 29, 2), // 29 Feb with no year: kept
      { ...sd('0e0e', 1, 1), label: '  ' },
      { ...sd('0f0f', 3, 3), year: 'x', task_year: 1.5 },
    ],
    moments: [
      { key: 'abc123', date: '2026-10-12', what: 'Concert', place: 'Test Hall' },
      { key: 'abc124', date: '2026-10-13', what: 'Walk', place: '' },
      { key: 'abc', date: '2026-10-12', what: 'Bad key', place: null },
      { key: 'abc125', date: '12.10.2026', what: 'Bad date', place: null },
      { key: 'abc127', date: '2026-13-45', what: 'No such day', place: null },
      { key: 'abc128', date: '2026-02-30', what: 'No such day', place: null },
      { key: 'abc126', date: '2026-10-12', place: null },
    ],
  })
  expect(r.together_since).toBe('2026-09-01')
  expect(r.details).toEqual([{ section: 'Favourites', label: 'Tea', value: 'Green\nno sugar' }])
  expect(r.special_dates).toEqual([
    { key: 'a1b2', label: 'Test anniversary', day: 12, month: 5, year: 2024, task_year: 2026 },
    { key: '0a0d', label: 'Test anniversary', day: 29, month: 2, year: null, task_year: null },
    { key: '0f0f', label: 'Test anniversary', day: 3, month: 3, year: null, task_year: null },
  ])
  expect(toFriend({ ...base, together_since: '2026-02-30' }).together_since).toBeNull()
  expect(r.moments).toEqual([
    { key: 'abc123', date: '2026-10-12', what: 'Concert', place: 'Test Hall' },
    { key: 'abc124', date: '2026-10-13', what: 'Walk', place: null },
  ])
  expect(newFriend('Test New', new Date('2026-12-20T08:00:00Z'))).toMatchObject({ together_since: null, details: [], special_dates: [], moments: [] })
})

// --- Review 20.12: old device copies, and saves that race the special-date run ---

/** Holds the first call matching `when` (checked when it is awaited) until the returned release() is called. */
function holdWhen(when: (c: any) => boolean): () => void {
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  let used = false
  const orig = fake.v.supabase.from.getMockImplementation()
  fake.v.supabase.from.mockImplementation((t: string) => {
    const b = orig(t)
    const call = fake.v.calls[fake.v.calls.length - 1]
    const h: ProxyHandler<any> = { get(target, p: string) {
      if (p === 'then') {
        if (!used && when(call)) { used = true; return (ok: any, bad: any) => gate.then(() => target.then(ok, bad)) }
        return (ok: any, bad: any) => target.then(ok, bad)
      }
      return (...a: unknown[]) => { target[p](...a); return new Proxy(b, h) }
    } }
    return new Proxy(b, h)
  })
  return () => { fake.v.supabase.from.mockImplementation(orig); release() }
}
const isTodoUpsert = (c: any) => c.table === 'todo' && !!fake.v.op(c, 'upsert')
const todoDeletes = () => fake.v.calls.filter((c: any) => c.table === 'todo' && fake.v.op(c, 'delete')).map((c: any) => fake.v.op(c, 'eq')[1])
const tick = () => new Promise((r) => setTimeout(r, 10))

test('a device copy saved by the older version reads with the new fields defaulted, a queued old row too', async () => {
  const { details: _d, special_dates: _s, moments: _m, together_since: _t, ...old } = friend({ name: 'Test Old' })
  const queued = { ...old, id: 'f0000000-0000-4000-8000-0000000000aa', name: 'Test Queued' }
  localStorage.setItem('cache:friends', JSON.stringify([old]))
  localStorage.setItem('outbox:friends', JSON.stringify([{ op: 'upsert', row: queued }]))
  const { peekFriends, listFriends } = await import('./friends')
  const shape = (xs: any[]) => xs.map((f) => [f.name, f.details, f.special_dates, f.moments, f.together_since])
  const want = [['Test Old', [], [], [], null], ['Test Queued', [], [], [], null]]
  expect(shape(peekFriends()!)).toEqual(want)
  // Offline load falls back to the same copy: read the same way.
  fake.v.fail(new TypeError('Failed to fetch'))
  expect(shape(await listFriends())).toEqual(want)
})

test('a special date removed while its to-do is being saved: not marked, and that to-do is taken back', async () => {
  const keep = sd('0b0b', 10, 3)
  const f = friend({ special_dates: [sd('c0de', 22, 12), keep] })
  const { runBirthdays, patchFriend } = await import('./friends')
  const { specialTodoId } = await import('../friends/friends')
  fake.v.answer({ data: [f], error: null })
  const release = holdWhen(isTodoUpsert)
  const run = runBirthdays('2026-12-20')
  await vi.waitFor(() => expect(ups('todo')).toHaveLength(1))
  // Meanwhile the user removes the date on the profile (its open to-do is not there yet to remove).
  await patchFriend(f.id, { special_dates: [keep] })
  release()
  expect(await run).toBe(0)
  // The to-do was still saved, then taken back; the only friend write is the user's removal (nothing brings the date back).
  expect(fake.v.op(ups('todo')[0], 'upsert')[0].id).toBe(specialTodoId(f.id, 'c0de', '2026-12-22'))
  expect(todoDeletes()).toEqual([specialTodoId(f.id, 'c0de', '2026-12-22')])
  expect(updates('friend').map((c: any) => fake.v.op(c, 'update')[0])).toEqual([{ special_dates: [keep] }])
})

test('a special date moved while its to-do is being saved: not marked; the next run makes the to-do on the new day', async () => {
  const f = friend({ special_dates: [sd('c0de', 22, 12)] })
  const { runBirthdays, patchFriend } = await import('./friends')
  const { specialTodoId } = await import('../friends/friends')
  fake.v.answer({ data: [f], error: null })
  const release = holdWhen(isTodoUpsert)
  const run = runBirthdays('2026-12-20')
  await vi.waitFor(() => expect(ups('todo')).toHaveLength(1))
  const moved = [sd('c0de', 26, 12)]
  await patchFriend(f.id, { special_dates: moved })
  release()
  expect(await run).toBe(0)
  expect(todoDeletes()).toEqual([specialTodoId(f.id, 'c0de', '2026-12-22')])
  expect(updates('friend').map((c: any) => fake.v.op(c, 'update')[0])).toEqual([{ special_dates: moved }])
  // Next load: the server has the moved date, unmarked; a new row for 26 Dec.
  fake.v.answer({ data: [{ ...f, special_dates: moved }], error: null })
  expect(await runBirthdays('2026-12-20')).toBe(1)
  expect(fake.v.op(ups('todo')[1], 'upsert')[0]).toMatchObject({ id: specialTodoId(f.id, 'c0de', '2026-12-26'), due: '2026-12-26' })
  expect(fake.v.op(updates('friend').at(-1), 'update')).toEqual([{ special_dates: [{ ...moved[0], task_year: 2026 }] }])
})

test('the special-date mark waits for a profile save still on its way, and builds on it', async () => {
  const a = sd('c0de', 22, 12)
  const nameDay = sd('0b0b', 10, 3, { label: 'Name day' })
  const f = friend({ special_dates: [a] })
  localStorage.setItem('cache:friends', JSON.stringify([f]))
  const { runBirthdays, patchFriend } = await import('./friends')
  const release = holdWhen((c) => c.table === 'friend' && !!fake.v.op(c, 'update'))
  // The user adds a name day on a slow connection: the update is on its way.
  const save = patchFriend(f.id, { special_dates: [a, nameDay] })
  await vi.waitFor(() => expect(updates('friend')).toHaveLength(1))
  fake.v.answer({ data: [f], error: null }) // the server does not have it yet
  const run = runBirthdays('2026-12-20')
  await vi.waitFor(() => expect(ups('todo')).toHaveLength(1))
  await tick() // the run is now at the mark
  release()
  await save
  expect(await run).toBe(1)
  // Sent after that save, with the name day in it: the stale list never lands last.
  expect(updates('friend').map((c: any) => fake.v.op(c, 'update')[0])).toEqual([
    { special_dates: [a, nameDay] },
    { special_dates: [{ ...a, task_year: 2026 }, nameDay] },
  ])
})

test('20.12: a queued edit from the older version with "Contact" or no closeness shows as Acquaintance; other fields kept', async () => {
  const a = friend({ name: 'Test Ana', closeness: 'Friend' })
  const b = friend({ id: 'f0000000-0000-4000-8000-0000000000bb', name: 'Test Bob', closeness: 'Close friend' })
  localStorage.setItem('cache:friends', JSON.stringify([a, b]))
  localStorage.setItem('outbox:friends', JSON.stringify([
    { op: 'patch', id: a.id, fields: { closeness: 'Contact', city: 'Arad' } },
    { op: 'patch', id: b.id, fields: { closeness: null } },
  ]))
  const { peekFriends } = await import('./friends')
  expect(peekFriends()!.map((f) => [f.name, f.closeness, f.city, (f as any).queued])).toEqual([
    ['Test Ana', 'Acquaintance', 'Arad', true], ['Test Bob', 'Acquaintance', null, true],
  ])
})
