import { vi } from 'vitest'
import type { Group, Item, TripLine } from '../lists/groceries'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const load = () => import('./groceries')

// Made-up catalog.
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const cat: Group = { id: ID(1), kind: 'category', name: 'Test aisle', position: 1 }
const freq: Group = { id: ID(2), kind: 'frequency', name: 'When needed', position: 1 }
const item = (n: number, name: string, extra: Partial<Item> = {}): Item => ({
  id: ID(100 + n), name, category_id: cat.id, frequency_id: freq.id, position: n, qty: 0, auto_added: false, ...extra,
})
const apples = item(1, 'Test apples')
const pears = item(2, 'Test pears')
const NOW = new Date('2026-12-19T08:00:00Z') // Sat 19 Dec, Bucharest

/** Queue the four answers of one online loadGroceries(): groups, items, archive lines, settings. */
function answerLoad(items: Item[], lines: any[] = [], week: string | null = null) {
  fake.v.answer({ data: [cat, freq], error: null })
  fake.v.answer({ data: items, error: null })
  fake.v.answer({ data: lines, error: null })
  fake.v.answer({ data: week ? { grocery_autoadd_week: week } : null, error: null })
}
/** A server line row (20.12: own tick time and Bucharest day). */
const lineRow = (n: number, it: Item, qty: number, bought_at: string, day = bought_at.slice(0, 10)) =>
  ({ id: ID(500 + n), item_id: it.id, name: it.name, qty, bought_at, day })
const asLine = (r: ReturnType<typeof lineRow>): TripLine => r
const upserts = (table: string) => fake.v.calls.filter((c: any) => c.table === table && fake.v.op(c, 'upsert'))

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  setOnline(true)
  await import('./supabase') // creates the fake before a test queues answers
})
afterEach(() => fake.v?.reset())

test('loadGroceries reads groups, items, archive lines ticked in the last 30 days and the auto-add week', async () => {
  const l = lineRow(1, apples, 2, '2026-12-12T10:00:00Z')
  answerLoad([apples], [l], '2026-12-12')
  const g = await (await load()).loadGroceries(NOW)
  expect(g.groups).toEqual([cat, freq])
  expect(g.items).toEqual([apples])
  expect(g.lines).toEqual([asLine(l)])
  expect(g.autoaddWeek).toBe('2026-12-12')
  // 20.12: straight from grocery_trip_line by its own tick time, no longer through grocery_trip.
  expect(fake.v.calls.some((c: any) => c.table === 'grocery_trip')).toBe(false)
  const lines = fake.v.calls.find((c: any) => c.table === 'grocery_trip_line')
  expect(fake.v.op(lines, 'select')).toEqual(['id,item_id,name,qty,bought_at,day,trip_id'])
  expect(fake.v.op(lines, 'gte')).toEqual(['bought_at', '2026-11-19T08:00:00.000Z'])
  // got is no longer read.
  expect(fake.v.op(fake.v.calls.find((c: any) => c.table === 'grocery_item'), 'select')[0]).not.toMatch(/got/)
})

test('offline add survives reload and sends once', async () => {
  setOnline(false)
  expect(await (await load()).saveItem({ ...apples, qty: 1 })).toBe('queued')
  vi.resetModules()
  setOnline(true)
  const g = await load()
  expect(g.groceriesPending()).toBe(true)
  expect(await g.flushGroceries()).toBe(1)
  expect(await g.flushGroceries()).toBe(0)
  const ups = upserts('grocery_item')
  expect(ups).toHaveLength(1)
  expect(fake.v.op(ups[0], 'upsert')).toEqual([
    { id: apples.id, name: 'Test apples', category_id: cat.id, frequency_id: freq.id, position: 1, qty: 1, got: false, auto_added: false },
    { onConflict: 'id' },
  ])
})

test('offline: cached catalog with queued changes on top', async () => {
  answerLoad([apples, pears])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  await g.saveItem({ ...apples, qty: 2 })
  await g.deleteItem(pears.id)
  fake.v.fail(new TypeError('Failed to fetch'))
  fake.v.fail(new TypeError('Failed to fetch'))
  fake.v.fail(new TypeError('Failed to fetch'))
  fake.v.fail(new TypeError('Failed to fetch'))
  setOnline(true)
  const got = await g.loadGroceries(NOW)
  expect(got.items).toEqual([{ ...apples, qty: 2, queued: true }])
  expect(got.groups).toEqual([cat, freq])
  setOnline(false)
  expect(await g.groceryBadge()).toBe(1)
})

test('two quantity changes of one item send only the last', async () => {
  setOnline(false)
  const g = await load()
  await g.saveItem({ ...apples, qty: 1 })
  await g.saveItem({ ...apples, qty: 2 })
  setOnline(true)
  expect(await g.flushGroceries()).toBe(1)
  const ups = upserts('grocery_item')
  expect(ups).toHaveLength(1)
  expect(fake.v.op(ups[0], 'upsert')[0]).toMatchObject({ id: apples.id, qty: 2 })
})

// --- 20.12: tick = one archive line + the item off the list; untick undoes both ---
const ticked = (it: Item, now = NOW, id = ID(700)): { line: TripLine; item: Item } => {
  const at = now.toISOString()
  return { line: { id, item_id: it.id, name: it.name, qty: it.qty, bought_at: at, day: '2026-12-19' }, item: { ...it, qty: 0, auto_added: false } }
}

test('saveTick sends the line (bought_at, Bucharest day, no trip), then the item at qty 0 with got false', async () => {
  const g = await load()
  const t = ticked({ ...apples, qty: 3, auto_added: true })
  expect(await g.saveTick(t.line, t.item)).toBe('saved')
  expect(fake.v.calls.map((c: any) => c.table)).toEqual(['grocery_trip_line', 'grocery_item'])
  expect(fake.v.op(upserts('grocery_trip_line')[0], 'upsert')).toEqual([
    { id: ID(700), item_id: apples.id, name: 'Test apples', qty: 3, bought_at: NOW.toISOString(), day: '2026-12-19', trip_id: null },
    { onConflict: 'id' },
  ])
  expect(fake.v.op(upserts('grocery_item')[0], 'upsert')[0]).toEqual(
    { id: apples.id, name: 'Test apples', category_id: cat.id, frequency_id: freq.id, position: 1, qty: 0, got: false, auto_added: false },
  )
})

test('saveUntick deletes the line, then saves the item with its quantity back', async () => {
  const g = await load()
  const t = ticked({ ...apples, qty: 3 })
  expect(await g.saveUntick(t.line, { ...apples, qty: 3 })).toBe('saved')
  expect(fake.v.calls.map((c: any) => c.table)).toEqual(['grocery_trip_line', 'grocery_item'])
  expect(fake.v.op(fake.v.calls[0], 'delete')).toBeDefined()
  expect(fake.v.op(fake.v.calls[0], 'eq')).toEqual(['id', ID(700)])
  expect(fake.v.op(upserts('grocery_item')[0], 'upsert')[0]).toMatchObject({ id: apples.id, qty: 3 })
})

test('a tick retried after a network error does not duplicate (same line id)', async () => {
  const g = await load()
  fake.v.fail(new TypeError('Failed to fetch')) // line: connection lost
  const t = ticked({ ...apples, qty: 2 })
  expect(await g.saveTick(t.line, t.item)).toBe('queued')
  expect(await g.flushGroceries()).toBe(2) // the line, then the item
  const ids = upserts('grocery_trip_line').map((c: any) => fake.v.op(c, 'upsert')[0].id)
  expect(ids).toEqual([ID(700), ID(700)])
  expect(await g.flushGroceries()).toBe(0)
})

test('offline tick: item off the list and the line in the archive at once; untick then replays in order', async () => {
  answerLoad([{ ...apples, qty: 2 }, { ...pears, qty: 1 }])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  const t = ticked({ ...apples, qty: 2 })
  expect(await g.saveTick(t.line, t.item)).toBe('queued')
  const got = await g.loadGroceries(NOW)
  expect(got.items.find((i) => i.id === apples.id)).toMatchObject({ qty: 0, queued: true })
  expect(got.lines).toEqual([t.line])
  await g.saveUntick(t.line, { ...apples, qty: 2 })
  const back = g.peekGroceries()!
  expect(back.lines).toEqual([])
  expect(back.items.find((i) => i.id === apples.id)).toMatchObject({ qty: 2 })
  // Tick and untick never coalesce: line, item, delete line, item.
  expect(JSON.parse(localStorage.getItem('outbox:groceries')!).map((o: any) => o.op)).toEqual(['line', 'item', 'delLine', 'item'])
  setOnline(true)
  fake.v.reset()
  await g.flushGroceries()
  expect(tables()).toEqual(['grocery_trip_line', 'grocery_item', 'grocery_trip_line', 'grocery_item'])
})

test('the same item ticked twice keeps two archive lines', async () => {
  answerLoad([{ ...apples, qty: 1 }])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  const a = ticked({ ...apples, qty: 1 }, NOW, ID(701))
  await g.saveTick(a.line, a.item)
  await g.saveItem({ ...apples, qty: 2 })
  const b = ticked({ ...apples, qty: 2 }, new Date(NOW.getTime() + 3_600_000), ID(702))
  await g.saveTick(b.line, b.item)
  expect(g.peekGroceries()!.lines.map((l) => [l.id, l.qty])).toEqual([[ID(701), 1], [ID(702), 2]])
})

test('saveTrip saves the trip, then points its lines to it; offline it waits behind the ticks', async () => {
  const t = ticked({ ...apples, qty: 1 })
  const trip = { id: ID(900), finished_at: NOW.toISOString(), day: '2026-12-19' }
  const g = await import('./groceries')
  setOnline(false)
  await g.saveTick(t.line, t.item)
  expect(await g.saveTrip(trip, [t.line.id])).toBe('queued')
  expect(g.peekGroceries()?.lines ?? (await g.loadGroceries(NOW)).lines).toEqual([{ ...t.line, trip_id: ID(900) }])
  setOnline(true)
  await g.flushGroceries()
  expect(tables()).toEqual(['grocery_trip_line', 'grocery_item', 'grocery_trip', 'grocery_trip_line'])
  const last = fake.v.calls.at(-1)
  expect(fake.v.op(last, 'update')).toEqual([{ trip_id: ID(900) }])
  expect(fake.v.op(last, 'in')).toEqual(['id', [t.line.id]])
})

test('deleting an item drops its archive lines from the saved copy (cascade, 20.12)', async () => {
  answerLoad([apples], [lineRow(1, apples, 2, '2026-12-18T10:00:00Z')])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  await g.deleteItem(apples.id)
  expect(g.peekGroceries()!.lines).toEqual([])
})

test('lines past 30 days are hidden from the saved copy', async () => {
  answerLoad([apples], [lineRow(1, apples, 2, '2026-12-18T10:00:00Z')])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  expect((await g.loadGroceries(new Date('2027-01-17T09:00:00Z'))).lines).toHaveLength(1)
  expect((await g.loadGroceries(new Date('2027-01-17T11:00:00Z'))).lines).toEqual([])
})

test('runAutoAdd twice in one week adds once', async () => {
  const lines = ['2026-12-01', '2026-12-08', '2026-12-15'].map((d, i) => lineRow(i, apples, 4, `${d}T10:00:00Z`))
  answerLoad([apples, pears], lines, '2026-12-12')
  const g = await load()
  expect(await g.runAutoAdd(NOW)).toBe(1)
  const [up] = upserts('grocery_item')
  expect(fake.v.op(up, 'upsert')[0]).toMatchObject({ id: apples.id, qty: 4, auto_added: true })
  const [week] = upserts('settings')
  expect(fake.v.op(week, 'upsert')).toEqual([{ grocery_autoadd_week: '2026-12-19' }, { onConflict: 'user_id' }])

  // The server now holds the week; apples were removed from the list again.
  fake.v.reset()
  answerLoad([apples, pears], lines, '2026-12-19')
  expect(await g.runAutoAdd(NOW)).toBe(0)
  expect(upserts('grocery_item')).toHaveLength(0)
})

test('runAutoAdd: two ticks on one day count as one trip (20.12)', async () => {
  const lines = [
    lineRow(1, apples, 1, '2026-12-08T08:00:00Z'),
    lineRow(2, apples, 1, '2026-12-08T16:00:00Z'),
    lineRow(3, apples, 1, '2026-12-15T10:00:00Z'),
  ]
  answerLoad([apples], lines, null)
  const g = await load()
  expect(await g.runAutoAdd(NOW)).toBe(0)
  expect(upserts('grocery_item')).toHaveLength(0)
})

test('runAutoAdd offline twice in one week adds once (queued week counts)', async () => {
  const lines = ['2026-12-01', '2026-12-08', '2026-12-15'].map((d, i) => lineRow(i, apples, 4, `${d}T10:00:00Z`))
  answerLoad([apples], lines, null)
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  expect(await g.runAutoAdd(NOW)).toBe(1)
  expect(await g.runAutoAdd(NOW)).toBe(0)
  expect(JSON.parse(localStorage.getItem('outbox:groceries')!).map((o: any) => o.op)).toEqual(['item', 'autoadd'])
})

test('every save tells the app the lists changed', async () => {
  const { LISTS_CHANGED } = await import('../lists/events')
  const seen = vi.fn()
  window.addEventListener(LISTS_CHANGED, seen)
  const g = await load()
  await g.saveItem({ ...apples, qty: 1 })
  await g.saveGroup(cat)
  window.removeEventListener(LISTS_CHANGED, seen)
  expect(seen).toHaveBeenCalledTimes(2)
})

test('deleteGroup refused by server shows the server message', async () => {
  const msg = 'update or delete on table "grocery_group" violates foreign key constraint "grocery_item_category_id_fkey" on table "grocery_item"'
  fake.v.answer({ data: null, error: { message: msg } })
  const g = await load()
  await expect(g.deleteGroup(cat.id)).rejects.toThrow(new RegExp(`^${msg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
  expect(g.groceriesPending()).toBe(false)
  const [del] = fake.v.calls
  expect(del.table).toBe('grocery_group')
  expect(fake.v.op(del, 'eq')).toEqual(['id', cat.id])
})

// --- saved copy first ---

test('peekGroceries is null before any load', async () => {
  expect((await load()).peekGroceries()).toBeNull()
})

test('peekGroceries returns the last loaded catalog', async () => {
  answerLoad([apples])
  await (await load()).loadGroceries(NOW)
  vi.resetModules() // the app is opened again
  expect((await load()).peekGroceries()!.items).toEqual([apples])
})

test('peekGroceries applies queued saves', async () => {
  answerLoad([apples])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  await g.saveItem({ ...apples, qty: 2 })
  expect(g.peekGroceries()!.items).toEqual([{ ...apples, qty: 2, queued: true }])
})

test('an answer older than a saved item is dropped', async () => {
  answerLoad([apples])
  const g = await load()
  await g.loadGroceries(NOW)
  let release!: (v: unknown) => void
  fake.v.answer(new Promise((r) => { release = r })) // groups: held back
  fake.v.answer({ data: [apples], error: null }) // items: still qty 0
  fake.v.answer({ data: [], error: null })
  fake.v.answer({ data: null, error: null })
  const reading = g.loadGroceries(NOW)
  await g.saveItem({ ...apples, qty: 2 })
  release({ data: [cat, freq], error: null })
  expect((await reading).items).toEqual([{ ...apples, qty: 2 }])
  expect(g.peekGroceries()!.items).toEqual([{ ...apples, qty: 2 }])
})

test('a tick is in peekGroceries without a reload', async () => {
  answerLoad([{ ...apples, qty: 2 }, { ...pears, qty: 1 }])
  const g = await load()
  await g.loadGroceries(NOW)
  const t = ticked({ ...apples, qty: 2 })
  await g.saveTick(t.line, t.item)
  const after = g.peekGroceries()!
  expect(after.items.map((i) => [i.name, i.qty])).toEqual([['Test apples', 0], ['Test pears', 1]])
  expect(after.lines.map((l) => [l.name, l.qty])).toEqual([['Test apples', 2]])
})

test('a queued item sent later is in the saved copy', async () => {
  answerLoad([apples])
  const g = await load()
  await g.loadGroceries(NOW)
  setOnline(false)
  await g.saveItem({ ...apples, qty: 3 })
  setOnline(true)
  expect(await g.flushGroceries()).toBe(1)
  expect(g.peekGroceries()!.items).toEqual([{ ...apples, qty: 3 }])
})

// ---- Phase 4 review fixes: ordered log, guarded cache, refusals ----
const tables = () => fake.v.calls.map((c: any) => c.table)
const tick = () => new Promise((r) => setTimeout(r, 0))
function deferred() {
  let release!: (v: unknown) => void
  const p = new Promise((r) => { release = r })
  return { p, release }
}

test('tick then item edit replay in action order', async () => {
  const g = await load()
  // An edit still queued when the item is ticked online: it goes first, the tick after it.
  setOnline(false)
  await g.saveItem({ ...apples, qty: 2 })
  setOnline(true)
  const t = ticked({ ...apples, qty: 2 })
  expect(await g.saveTick(t.line, t.item)).toBe('saved')
  await g.flushGroceries()
  expect(tables()).toEqual(['grocery_item', 'grocery_trip_line', 'grocery_item'])
  expect(fake.v.op(upserts('grocery_item').at(-1), 'upsert')[0]).toMatchObject({ id: apples.id, qty: 0 })

  // A tick queued offline, then an online edit of the bought item: the edit lands after the line.
  fake.v.reset()
  setOnline(false)
  const p = ticked({ ...pears, qty: 1 }, NOW, ID(701))
  await g.saveTick(p.line, p.item)
  setOnline(true)
  expect(await g.saveItem({ ...pears, qty: 3 })).toBe('saved')
  await g.flushGroceries()
  expect(tables()).toEqual(['grocery_trip_line', 'grocery_item']) // the edit replaced the queued qty 0
  expect(fake.v.op(upserts('grocery_item').at(-1), 'upsert')[0]).toMatchObject({ id: pears.id, qty: 3 })
  expect(g.groceriesPending()).toBe(false)
})

test('queued item create stays before the line that references it', async () => {
  setOnline(false)
  const g = await load()
  const plums = item(3, 'Test plums', { qty: 1 })
  await g.saveItem(plums) // created offline
  const t = ticked(plums)
  await g.saveTick(t.line, t.item) // its line references it
  await g.saveItem({ ...plums, name: 'Test plums renamed', qty: 0 }) // edited later
  setOnline(true)
  await g.flushGroceries()
  expect(tables()).toEqual(['grocery_item', 'grocery_trip_line', 'grocery_item'])
  expect(fake.v.op(upserts('grocery_item')[0], 'upsert')[0]).toMatchObject({ id: plums.id, name: 'Test plums' })
  expect(fake.v.op(upserts('grocery_item')[1], 'upsert')[0]).toMatchObject({ id: plums.id, name: 'Test plums renamed' })
})

test('stale load cannot overwrite a newer cache', async () => {
  const g = await load()
  const slow = deferred()
  fake.v.answer(slow.p) // first load: groups answer arrives late
  fake.v.answer({ data: [apples], error: null })
  fake.v.answer({ data: [], error: null })
  fake.v.answer({ data: null, error: null })
  answerLoad([{ ...apples, qty: 5 }]) // second load: newer state
  const first = g.loadGroceries(NOW)
  const second = g.loadGroceries(NOW)
  await second
  slow.release({ data: [cat, freq], error: null })
  await first
  setOnline(false)
  expect((await g.loadGroceries(NOW)).items).toEqual([{ ...apples, qty: 5 }])
})

test('direct save updates the cache', async () => {
  answerLoad([apples])
  const g = await load()
  await g.loadGroceries(NOW)
  expect(await g.saveItem({ ...apples, qty: 4 })).toBe('saved')
  setOnline(false)
  expect((await g.loadGroceries(NOW)).items).toEqual([{ ...apples, qty: 4 }])
})

test('online save waits for a running flush of the same item', async () => {
  setOnline(false)
  const g = await load()
  await g.saveItem({ ...apples, qty: 1 })
  setOnline(true)
  const slow = deferred()
  fake.v.answer(slow.p)
  const flushing = g.flushGroceries()
  await tick() // the queued qty 1 is on its way
  const save = g.saveItem({ ...apples, qty: 2 })
  await tick()
  expect(upserts('grocery_item')).toHaveLength(1)
  slow.release({ data: null, error: null })
  expect(await save).toBe('saved')
  await flushing
  expect(upserts('grocery_item').map((c: any) => fake.v.op(c, 'upsert')[0].qty)).toEqual([1, 2])
  expect(g.groceriesPending()).toBe(false)
})

test('a partly sent tick is not doubled (lines by id)', async () => {
  const g = await load()
  fake.v.fail(new TypeError('Failed to fetch')) // line saved, but the answer was lost
  const t = ticked({ ...apples, qty: 2 })
  expect(await g.saveTick(t.line, t.item)).toBe('queued')
  answerLoad([apples], [{ id: t.line.id, item_id: apples.id, name: 'Test apples', qty: 2, bought_at: NOW.toISOString(), day: '2026-12-19' }])
  const got = await g.loadGroceries(NOW)
  expect(got.lines).toEqual([t.line])
})

test('refused op is dropped and its message recorded', async () => {
  const { LISTS_CHANGED } = await import('../lists/events')
  setOnline(false)
  const g = await load()
  await g.deleteGroup(cat.id)
  setOnline(true)
  const msg = 'update or delete on table "grocery_group" violates foreign key constraint "grocery_item_category_id_fkey" on table "grocery_item"'
  fake.v.answer({ data: null, error: { message: msg, code: "23514" } })
  const seen = vi.fn()
  window.addEventListener(LISTS_CHANGED, seen)
  expect(await g.flushGroceries()).toBe(0)
  window.removeEventListener(LISTS_CHANGED, seen)
  expect(seen).toHaveBeenCalled()
  expect(g.groceriesPending()).toBe(false)
  expect(g.groceryRefusals()).toEqual([msg])
  answerLoad([apples])
  expect((await g.loadGroceries(NOW)).groups).toEqual([cat, freq]) // no longer hidden on this device
  g.clearGroceryRefusals()
  expect(g.groceryRefusals()).toEqual([])
})

const oldTrip = (tripId: string) => ({
  op: 'trip',
  trip: { id: tripId, finished_at: '2026-12-18T15:00:00.000Z', day: '2026-12-18' },
  lines: [{ id: ID(901), trip_id: tripId, item_id: pears.id, name: 'Test pears', qty: 1 }],
})

test('old keyed outbox is migrated in order; its trip is sent as lines with the trip time and day', async () => {
  const tripId = ID(900)
  localStorage.setItem('outbox:groceries', JSON.stringify({
    [`item:${pears.id}`]: { op: 'item', item: { ...pears, qty: 1, got: true } },
    [`trip:${tripId}`]: { ...oldTrip(tripId), items: [{ ...pears, qty: 0, got: false }] },
    [`group:${cat.id}`]: { op: 'group', group: { ...cat, name: 'Test aisle renamed' } },
  }))
  const g = await load()
  expect(g.groceriesPending()).toBe(true)
  expect(Array.isArray(JSON.parse(localStorage.getItem('outbox:groceries')!))).toBe(true)
  await g.flushGroceries()
  expect(tables()).toEqual(['grocery_item', 'grocery_trip_line', 'grocery_item', 'grocery_group'])
  expect(fake.v.op(upserts('grocery_trip_line')[0], 'upsert')[0]).toEqual([
    { id: ID(901), item_id: pears.id, name: 'Test pears', qty: 1, bought_at: '2026-12-18T15:00:00.000Z', day: '2026-12-18', trip_id: null },
  ])
  expect(fake.v.op(upserts('grocery_item')[1], 'upsert')[0]).toMatchObject({ id: pears.id, qty: 0 })
  expect(g.groceriesPending()).toBe(false)
})

test('a trip queued by the old app (ordered log) is still sent, as lines, and shows in the archive', async () => {
  const tripId = ID(900)
  localStorage.setItem('outbox:groceries', JSON.stringify([oldTrip(tripId), { op: 'item', item: { ...pears, qty: 0, got: false } }]))
  setOnline(false)
  const g = await load()
  const queued = await g.loadGroceries(NOW)
  expect(queued.lines).toEqual([{ id: ID(901), item_id: pears.id, name: 'Test pears', qty: 1, bought_at: '2026-12-18T15:00:00.000Z', day: '2026-12-18' }])
  setOnline(true)
  expect(await g.flushGroceries()).toBe(2)
  expect(tables()).toEqual(['grocery_trip_line', 'grocery_item'])
  expect(fake.v.op(upserts('grocery_trip_line')[0], 'upsert')[0][0]).toMatchObject({ id: ID(901), bought_at: '2026-12-18T15:00:00.000Z', day: '2026-12-18', trip_id: null })
  expect(g.groceriesPending()).toBe(false)
})

test('a copy saved by the old app (lines without bought_at, day, id) still loads', async () => {
  localStorage.setItem('cache:groceries', JSON.stringify({
    groups: [cat, freq], items: [{ ...pears, got: false }], autoaddWeek: '2026-12-12',
    lines: [{ trip_id: ID(900), item_id: pears.id, name: 'Test pears', qty: 2, finished_at: '2026-12-18T23:00:00.000Z' }],
  }))
  setOnline(false)
  const g = await load()
  const got = await g.loadGroceries(NOW)
  expect(got.items.map((i) => i.id)).toEqual([pears.id])
  expect(got.lines).toEqual([{ id: expect.any(String), item_id: pears.id, name: 'Test pears', qty: 2, bought_at: '2026-12-18T23:00:00.000Z', day: '2026-12-19' }])
  // The invented id is kept, so the row stays the same from one read to the next.
  expect(g.peekGroceries()!.lines[0].id).toBe(got.lines[0].id)
})

test('a save refused while it waits behind queued ops rejects with the server message', async () => {
  setOnline(false)
  const g = await load()
  await g.saveItem({ ...apples, qty: 1 })
  setOnline(true)
  const msg = 'new row for relation "grocery_item" violates check constraint "grocery_item_qty_check"'
  fake.v.answer({ data: null, error: null }) // the queued apples go through
  fake.v.answer({ data: null, error: { message: msg, code: "23514" } })
  await expect(g.saveItem({ ...pears, qty: 120 })).rejects.toThrow(msg)
  expect(g.groceryRefusals()).toEqual([])
  expect(g.groceriesPending()).toBe(false)
})
