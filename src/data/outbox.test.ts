import { vi } from 'vitest'
import { clearRefusals, createLog, createOutbox, createWriteGuard, isNetworkError, isRefusal, listRefusals, recordRefusal } from './outbox'

type Item = { v: number }

beforeEach(() => { localStorage.clear() })

const net = () => new TypeError('Failed to fetch')

test('put twice keeps the last', () => {
  const box = createOutbox<Item>('t', async () => {}, isNetworkError)
  box.put('a', { v: 1 })
  box.put('a', { v: 2 })
  expect(box.items()).toEqual({ a: { v: 2 } })
  expect(JSON.parse(localStorage.getItem('t')!)).toEqual({ a: { v: 2 } })
})

test('flush sends each once and empties', async () => {
  const send = vi.fn(async () => {})
  const box = createOutbox<Item>('t', send, isNetworkError)
  box.put('a', { v: 1 }); box.put('b', { v: 2 })
  expect(await box.flush()).toBe(2)
  expect(await box.flush()).toBe(0)
  expect(send).toHaveBeenCalledTimes(2)
  expect(box.items()).toEqual({})
})

test('concurrent flush shares one run', async () => {
  const send = vi.fn(async () => {})
  const box = createOutbox<Item>('t', send, isNetworkError)
  box.put('a', { v: 1 })
  const [x, y] = await Promise.all([box.flush(), box.flush()])
  expect(x).toBe(1); expect(y).toBe(1)
  expect(send).toHaveBeenCalledTimes(1)
})

test('network error stops and keeps the rest', async () => {
  const send = vi.fn(async () => { throw net() })
  const box = createOutbox<Item>('t', send, isNetworkError)
  box.put('a', { v: 1 }); box.put('b', { v: 2 })
  expect(await box.flush()).toBe(0)
  expect(send).toHaveBeenCalledTimes(1)
  expect(Object.keys(box.items())).toEqual(['a', 'b'])
})

test('refusal keeps the item', async () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const send = vi.fn(async (i: Item) => { if (i.v === 1) throw { message: 'violates check constraint' } })
  const box = createOutbox<Item>('t', send, isNetworkError)
  box.put('a', { v: 1 }); box.put('b', { v: 2 })
  expect(await box.flush()).toBe(1)
  expect(box.items()).toEqual({ a: { v: 1 } })
  expect(err).toHaveBeenCalledWith(expect.stringContaining('violates check constraint'))
  err.mockRestore()
})

test('edited while sending is kept', async () => {
  let box!: ReturnType<typeof createOutbox<Item>>
  const send = vi.fn(async () => { box.put('a', { v: 9 }) })
  box = createOutbox<Item>('t', send, isNetworkError)
  box.put('a', { v: 1 })
  await box.flush()
  expect(box.items()).toEqual({ a: { v: 9 } })
})

// --- saves on their way (write guard) ---

function held<T>() {
  let release!: (v: T) => void
  const p = new Promise<T>((r) => { release = r })
  return { p, release }
}

test('a read that no save overlapped is fresh', async () => {
  const g = createWriteGuard<Item>()
  expect(await g.fresh(async () => 'answer', () => true)).toBe('answer')
})

test('a save that starts and lands during a read makes its answer stale', async () => {
  const g = createWriteGuard<Item>()
  const overlapped = g.mark()
  await g.track('a', { v: 1 }, async () => {})
  expect(overlapped()).toBe(true)
  expect(g.mark()()).toBe(false)
})

test('a save already on its way when a read starts makes its answer stale, even once it lands', async () => {
  const g = createWriteGuard<Item>()
  const h = held<void>()
  const saving = g.track('a', { v: 1 }, () => h.p)
  const overlapped = g.mark()
  expect(overlapped()).toBe(true)
  h.release()
  await saving
  expect(overlapped()).toBe(true)
})

test('flying lists the saves being sent and drops them when they settle, refused or not', async () => {
  const g = createWriteGuard<Item>()
  const h = held<void>()
  const saving = g.track('a', { v: 1 }, () => h.p)
  expect(g.flying()).toEqual([{ v: 1 }])
  h.release()
  await saving
  expect(g.flying()).toEqual([])
  await expect(g.track('b', { v: 2 }, async () => { throw new Error('refused') })).rejects.toThrow('refused')
  expect(g.flying()).toEqual([])
})

test('a newer save of the same id is not dropped when the older one lands', async () => {
  const g = createWriteGuard<Item>()
  const first = held<void>()
  const second = held<void>()
  const a = g.track('a', { v: 1 }, () => first.p)
  const b = g.track('a', { v: 2 }, () => second.p)
  first.release()
  await a
  expect(g.flying()).toEqual([{ v: 2 }])
  second.release()
  await b
})

test('an overlapped answer is dropped when the device has its own copy', async () => {
  const g = createWriteGuard<Item>()
  const read = vi.fn(async () => { await g.track('a', { v: 1 }, async () => {}); return 'old' })
  expect(await g.fresh(read, () => true)).toBeNull()
  expect(read).toHaveBeenCalledTimes(1)
})

test('an overlapped answer with no copy on the device is asked for once more', async () => {
  const g = createWriteGuard<Item>()
  let n = 0
  const read = vi.fn(async () => { if (n++ === 0) await g.track('a', { v: 1 }, async () => {}); return `answer ${n}` })
  expect(await g.fresh(read, () => false)).toBe('answer 2')
})

test('a save that never lands cannot make a read ask forever', async () => {
  const g = createWriteGuard<Item>()
  void g.track('a', { v: 1 }, () => new Promise<void>(() => {}))
  const read = vi.fn(async () => 'best available')
  expect(await g.fresh(read, () => false)).toBe('best available')
  expect(read).toHaveBeenCalledTimes(2)
})

// ---- createLog: ordered log (phase 4 fix) ----
type Op = { k: string; v: number }
const keyOf = (o: Op) => o.k

test('log: same key as the last entry replaces in place, otherwise appends; nothing reorders', () => {
  const log = createLog<Op>('l', async () => {}, isNetworkError, keyOf)
  log.append({ k: 'a', v: 1 })
  log.append({ k: 'b', v: 1 })
  log.append({ k: 'a', v: 2 })
  log.append({ k: 'a', v: 3 })
  expect(log.entries()).toEqual([{ k: 'a', v: 1 }, { k: 'b', v: 1 }, { k: 'a', v: 3 }])
  expect(log.size()).toBe(3)
  expect(JSON.parse(localStorage.getItem('l')!)).toEqual(log.entries())
})

test('log: flush sends FIFO and stops at the first network error, keeping it and the rest', async () => {
  const sent: Op[] = []
  const send = vi.fn(async (o: Op) => { if (o.k === 'b') throw net(); sent.push(o) })
  const log = createLog<Op>('l', send, isNetworkError, keyOf)
  log.append({ k: 'a', v: 1 }); log.append({ k: 'b', v: 1 }); log.append({ k: 'c', v: 1 })
  expect(await log.flush()).toBe(1)
  expect(sent).toEqual([{ k: 'a', v: 1 }])
  expect(log.entries()).toEqual([{ k: 'b', v: 1 }, { k: 'c', v: 1 }])
})

test('log: concurrent flush shares one run', async () => {
  const send = vi.fn(async () => {})
  const log = createLog<Op>('l', send, isNetworkError, keyOf)
  log.append({ k: 'a', v: 1 })
  const [x, y] = await Promise.all([log.flush(), log.flush()])
  expect(x).toBe(1); expect(y).toBe(1)
  expect(send).toHaveBeenCalledTimes(1)
  expect(log.flushing()).toBe(false)
})

test('log: an op replaced while being sent is sent again with its new value', async () => {
  let log!: ReturnType<typeof createLog<Op>>
  const sent: Op[] = []
  const send = vi.fn(async (o: Op) => { sent.push(o); if (o.v === 1) log.append({ k: 'a', v: 2 }) })
  log = createLog<Op>('l', send, isNetworkError, keyOf)
  log.append({ k: 'a', v: 1 })
  expect(await log.flush()).toBe(2)
  expect(sent).toEqual([{ k: 'a', v: 1 }, { k: 'a', v: 2 }])
  expect(log.size()).toBe(0)
})

test('log: a refused op leaves the log, goes to onRefuse, and the flush goes on', async () => {
  const refused: [Op, string][] = []
  const send = vi.fn(async (o: Op) => { if (o.k === 'a') throw { message: 'violates foreign key constraint', code: '23503' } })
  const log = createLog<Op>('l', send, isNetworkError, keyOf, (o, m) => { refused.push([o, m]) })
  log.append({ k: 'a', v: 1 }); log.append({ k: 'b', v: 1 })
  expect(await log.flush()).toBe(1)
  expect(log.size()).toBe(0)
  expect(refused).toEqual([[{ k: 'a', v: 1 }, 'violates foreign key constraint']])
})

test('refusal store keeps the newest 20 messages word for word and fires lists:changed', async () => {
  const { LISTS_CHANGED } = await import('../lists/events')
  const seen = vi.fn()
  window.addEventListener(LISTS_CHANGED, seen)
  for (let i = 1; i <= 21; i++) recordRefusal('groceries', `Test refusal ${i}`)
  window.removeEventListener(LISTS_CHANGED, seen)
  expect(seen).toHaveBeenCalledTimes(21)
  const list = listRefusals('groceries')
  expect(list).toHaveLength(20)
  expect(list[0]).toBe('Test refusal 2')
  expect(list[19]).toBe('Test refusal 21')
  expect(listRefusals('todos')).toEqual([])
  clearRefusals('groceries')
  expect(listRefusals('groceries')).toEqual([])
})

test('log: server faults and auth errors keep the op and everything after it for a later flush', async () => {
  const faults: unknown[] = [
    { message: '<html>502 Bad Gateway</html>', code: '' },
    { message: 'Service Unavailable' },
    { message: 'JWT expired', code: 'PGRST301' },
    { message: 'new row violates row-level security policy', code: '42501' },
    { message: 'AbortError: signal is aborted without reason', code: '' },
  ]
  for (const fault of faults) {
    localStorage.clear()
    const refused: string[] = []
    const send = vi.fn(async (o: Op) => { if (o.k === 'a') throw fault })
    const log = createLog<Op>('l', send, isNetworkError, keyOf, (_o, m) => { refused.push(m) })
    log.append({ k: 'a', v: 1 }); log.append({ k: 'b', v: 1 })
    expect(await log.flush()).toBe(0)
    expect(log.entries()).toEqual([{ k: 'a', v: 1 }, { k: 'b', v: 1 }])
    expect(refused).toEqual([])
  }
})

test('isRefusal: only definite data refusals count', () => {
  expect(isRefusal({ code: '23505', message: 'duplicate key' })).toBe(true)
  expect(isRefusal({ code: '22P02', message: 'invalid input syntax' })).toBe(true)
  expect(isRefusal({ code: '42703', message: 'column does not exist' })).toBe(true)
  expect(isRefusal({ code: 'PGRST204', message: 'column not found' })).toBe(true)
  expect(isRefusal({ code: '42501', message: 'rls' })).toBe(false)
  expect(isRefusal({ code: 'PGRST301', message: 'JWT expired' })).toBe(false)
  expect(isRefusal({ message: '503' })).toBe(false)
  expect(isRefusal(new TypeError('Failed to fetch'))).toBe(false)
})
