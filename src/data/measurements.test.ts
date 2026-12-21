import { vi } from 'vitest'
import type { Measures } from '../health/measure'

const upsert = vi.hoisted(() => vi.fn())
const order = vi.hoisted(() => vi.fn())
const from = vi.hoisted(() => vi.fn(() => ({ upsert, select: () => ({ order }) })))
const onAuthStateChange = vi.hoisted(() => vi.fn())
vi.mock('./supabase', () => ({ supabase: { from, auth: { onAuthStateChange } } }))

// Made-up values.
const HEIGHT = 170
const m: Measures = { weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: 100, hip_cm: 105, thigh_cm: 60 }

function setOnline(v: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
}

async function load() {
  return await import('./measurements')
}

beforeEach(() => {
  vi.resetModules()
  upsert.mockReset().mockResolvedValue({ error: null })
  order.mockReset()
  from.mockClear()
  localStorage.clear()
  localStorage.setItem('cache:settings', JSON.stringify({ height_cm: HEIGHT }))
  setOnline(true)
})

test('save upserts the week with its body fat (from the settings height)', async () => {
  const { saveWeek } = await load()
  expect(await saveWeek(5, '2026-01-05', m)).toBe('saved')
  expect(from).toHaveBeenCalledWith('measurement_week')
  expect(upsert).toHaveBeenCalledWith({ week: 5, week_start: '2026-01-05', ...m, body_fat: 26.92 }, { onConflict: 'user_id,week' })
})

test('without a height, the stored body fat is left as it is', async () => {
  localStorage.removeItem('cache:settings')
  const { saveWeek } = await load()
  expect(await saveWeek(5, '2026-01-05', m)).toBe('saved')
  expect(upsert).toHaveBeenCalledWith({ week: 5, week_start: '2026-01-05', ...m }, { onConflict: 'user_id,week' })
})

test('offline save is queued, not sent', async () => {
  setOnline(false)
  const { saveWeek } = await load()
  expect(await saveWeek(5, '2026-01-05', m)).toBe('queued')
  expect(upsert).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem('outbox:measurements')!)).toHaveProperty('5')
})

test('network error while online is queued', async () => {
  upsert.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const { saveWeek } = await load()
  expect(await saveWeek(5, '2026-01-05', m)).toBe('queued')
  expect(JSON.parse(localStorage.getItem('outbox:measurements')!)).toHaveProperty('5')
})

test('outbox survives reload, sends once', async () => {
  setOnline(false)
  await (await load()).saveWeek(5, '2026-01-05', m)
  vi.resetModules()
  setOnline(true)
  const { flushOutbox } = await load()
  expect(await flushOutbox()).toBe(1)
  expect(await flushOutbox()).toBe(0)
  expect(upsert).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem('outbox:measurements')).toBe('{}')
})

test('two offline edits of one week send only the last', async () => {
  setOnline(false)
  const { saveWeek, flushOutbox } = await load()
  await saveWeek(5, '2026-01-05', m)
  await saveWeek(5, '2026-01-05', { ...m, waist_cm: 99 })
  setOnline(true)
  expect(await flushOutbox()).toBe(1)
  expect(upsert).toHaveBeenCalledTimes(1)
  expect(upsert.mock.calls[0][0]).toMatchObject({ week: 5, waist_cm: 99 })
})

test('server error message is returned verbatim', async () => {
  upsert.mockRejectedValueOnce({ message: 'new row violates row-level security policy' })
  const { saveWeek } = await load()
  await expect(saveWeek(5, '2026-01-05', m)).rejects.toThrow(/^new row violates row-level security policy$/)
  expect(localStorage.getItem('outbox:measurements')).toBeNull()
})

test('server error returned as { error } is thrown verbatim', async () => {
  upsert.mockResolvedValueOnce({ error: { message: 'new row violates row-level security policy', code: '42501' } })
  const { saveWeek } = await load()
  await expect(saveWeek(5, '2026-01-05', m)).rejects.toThrow(/^new row violates row-level security policy$/)
})

test('online event flushes the outbox', async () => {
  setOnline(false)
  const { saveWeek, installOutboxSync } = await load()
  await saveWeek(5, '2026-01-05', m)
  const stop = installOutboxSync()
  setOnline(true)
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
  stop()
})

test('listWeeks returns rows newest first as numbers', async () => {
  order.mockResolvedValue({
    data: [{ week: 2, week_start: '2025-12-15', weight_kg: '99.5', neck_cm: null, chest_cm: null, bicep_cm: null, waist_cm: null, hip_cm: null, thigh_cm: null, body_fat: null, updated_at: 'x' }],
    error: null,
  })
  const { listWeeks } = await load()
  const rows = await listWeeks()
  expect(order).toHaveBeenCalledWith('week', { ascending: false })
  expect(rows[0].weight_kg).toBe(99.5)
  expect(rows[0].neck_cm).toBeNull()
})

test('listWeeks throws the server message verbatim', async () => {
  order.mockResolvedValue({ data: null, error: { message: 'JWT expired' } })
  const { listWeeks } = await load()
  await expect(listWeeks()).rejects.toThrow(/^JWT expired$/)
})

const serverRow = (week: number, over: Record<string, unknown> = {}) => ({
  week, week_start: '2026-01-05', weight_kg: 100, neck_cm: 40, chest_cm: 110, bicep_cm: 35, waist_cm: 100,
  hip_cm: 105, thigh_cm: 60, body_fat: 26.92, updated_at: 'x', ...over,
})

test('listWeeks shows queued edits over server rows', async () => {
  setOnline(false)
  const { saveWeek, listWeeks } = await load()
  await saveWeek(5, '2026-01-05', { ...m, waist_cm: 99 })
  await saveWeek(6, '2026-01-12', m)
  setOnline(true)
  order.mockResolvedValue({ data: [serverRow(5)], error: null })
  const rows = await listWeeks()
  expect(rows.map((r) => r.week)).toEqual([6, 5])
  expect(rows[1].waist_cm).toBe(99)
  expect(rows[1].body_fat).toBe(26.28) // recomputed from the queued neck 40 / waist 99
  expect(rows[1].queued).toBe(true)
})

test('listWeeks offline returns the last loaded weeks plus the queue', async () => {
  order.mockResolvedValueOnce({ data: [serverRow(5)], error: null })
  const { listWeeks, saveWeek } = await load()
  await listWeeks()
  vi.resetModules()
  setOnline(false)
  const mod = await load()
  await mod.saveWeek(6, '2026-01-12', m)
  order.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch' } })
  const rows = await mod.listWeeks()
  expect(rows.map((r) => r.week)).toEqual([6, 5])
  void saveWeek
})

test('listWeeks offline with nothing cached still throws the error verbatim', async () => {
  order.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const { listWeeks } = await load()
  await expect(listWeeks()).rejects.toThrow(/^Failed to fetch$/)
})

test('a failed flush is retried until the outbox is empty', async () => {
  vi.useFakeTimers()
  try {
    setOnline(false)
    const { saveWeek, installOutboxSync } = await load()
    await saveWeek(5, '2026-01-05', m)
    setOnline(true)
    upsert.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const stop = installOutboxSync()
    await vi.advanceTimersByTimeAsync(0)
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('outbox:measurements')).not.toBe('{}')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(upsert).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('outbox:measurements')).toBe('{}')
    await vi.advanceTimersByTimeAsync(120_000)
    expect(upsert).toHaveBeenCalledTimes(2) // nothing left, no more retries
    stop()
  } finally {
    vi.useRealTimers()
  }
})

test('returning to the app flushes the outbox', async () => {
  setOnline(false)
  const { saveWeek, installOutboxSync } = await load()
  await saveWeek(5, '2026-01-05', m)
  const stop = installOutboxSync()
  setOnline(true)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
  stop()
})

test('signing out removes the cached weeks from this device, keeps unsent edits', async () => {
  order.mockResolvedValueOnce({ data: [serverRow(5)], error: null })
  setOnline(false)
  const { listWeeks, saveWeek, installCacheGuard } = await load()
  await saveWeek(6, '2026-01-12', m)
  setOnline(true)
  await listWeeks()
  expect(localStorage.getItem('cache:measurements')).not.toBeNull()
  installCacheGuard()
  const handler = onAuthStateChange.mock.calls[0][0]
  handler('SIGNED_OUT', null)
  expect(localStorage.getItem('cache:measurements')).toBeNull()
  expect(localStorage.getItem('outbox:measurements')).toContain('"week":6')
})

// --- saved copy first ---

test('peekWeeks is null before any load', async () => {
  expect((await load()).peekWeeks()).toBeNull()
})

test('peekWeeks returns the last loaded weeks', async () => {
  order.mockResolvedValueOnce({ data: [serverRow(5)], error: null })
  await (await load()).listWeeks()
  vi.resetModules() // the app is opened again
  expect((await load()).peekWeeks()!.map((w) => w.week)).toEqual([5])
})

test('peekWeeks applies queued saves', async () => {
  order.mockResolvedValueOnce({ data: [serverRow(5)], error: null })
  const mod = await load()
  await mod.listWeeks()
  setOnline(false)
  await mod.saveWeek(6, '2026-01-12', m)
  expect(mod.peekWeeks()!.map((w) => [w.week, w.queued])).toEqual([[6, true], [5, undefined]])
})

test('an answer older than a saved week is dropped', async () => {
  order.mockResolvedValueOnce({ data: [serverRow(5)], error: null })
  const mod = await load()
  await mod.listWeeks()
  let release!: (v: unknown) => void
  order.mockReturnValueOnce(new Promise((r) => { release = r }))
  const reading = mod.listWeeks()
  await mod.saveWeek(5, '2026-01-05', { ...m, waist_cm: 99 })
  release({ data: [serverRow(5)], error: null }) // still waist 100
  const rows = await reading
  expect(rows[0].waist_cm).toBe(99)
  expect(rows[0].body_fat).toBe(26.28)
  expect(mod.peekWeeks()![0].waist_cm).toBe(99)
  expect(mod.peekWeeks()![0].queued).toBeUndefined()
})

test('a queued week sent later is in the saved copy', async () => {
  order.mockResolvedValueOnce({ data: [serverRow(5)], error: null })
  const mod = await load()
  await mod.listWeeks()
  setOnline(false)
  await mod.saveWeek(6, '2026-01-12', m)
  setOnline(true)
  expect(await mod.flushOutbox()).toBe(1)
  expect(mod.peekWeeks()!.map((w) => [w.week, w.queued])).toEqual([[6, undefined], [5, undefined]])
})
