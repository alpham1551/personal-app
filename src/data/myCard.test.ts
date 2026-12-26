import { vi } from 'vitest'

const fake = vi.hoisted(() => ({ v: null as any }))
vi.mock('./supabase', async () => {
  const { fakeSupabase } = await import('../test/supabaseChain')
  fake.v = fakeSupabase()
  return { supabase: fake.v.supabase }
})

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v })
const load = () => import('./myCard')
// Made-up links.
const row = { display_name: 'Sample Person', title: 'Sample title', linkedin: 'https://linkedin.com/in/sample', whatsapp: 'https://wa.me/40700000001', revolut: 'https://revolut.me/sample', photo: null }

beforeEach(() => { vi.resetModules(); localStorage.clear(); setOnline(true) })
afterEach(() => fake.v?.reset())

test('loads the one row and keeps a copy on the device', async () => {
  const m = await load()
  fake.v.answer({ data: row, error: null })
  expect(await m.loadCard()).toEqual(row)
  expect(fake.v.calls[0].table).toBe('my_card')
  expect(m.peekCard()).toEqual(row)
})

test('no row yet: an empty card, not an error', async () => {
  const m = await load()
  fake.v.answer({ data: null, error: null })
  expect(await m.loadCard()).toEqual(m.EMPTY_CARD)
})

test('offline: the device copy; with none, a clear error', async () => {
  const m = await load()
  fake.v.fail(new TypeError('Failed to fetch'))
  await expect(m.loadCard()).rejects.toThrow('Offline, and nothing saved on this device yet')
  fake.v.answer({ data: row, error: null })
  await m.loadCard()
  fake.v.fail(new TypeError('Failed to fetch'))
  expect(await m.loadCard()).toEqual(row)
})

test('a save with no connection is queued, shown at once, and sent once on flush', async () => {
  const m = await load()
  setOnline(false)
  const next = { ...row, title: 'New title' }
  expect(await m.saveCard(next)).toBe('queued')
  expect(m.peekCard()?.title).toBe('New title')
  expect(m.cardPending()).toBe(true)
  setOnline(true)
  fake.v.answer({ data: null, error: null })
  await m.flushCard()
  expect(fake.v.calls.filter((c: any) => fake.v.op(c, 'upsert'))).toHaveLength(1)
  expect(m.cardPending()).toBe(false)
})

test('a queued save is not overwritten by an older server copy', async () => {
  const m = await load()
  setOnline(false)
  await m.saveCard({ ...row, title: 'Queued' })
  setOnline(true)
  fake.v.answer({ data: row, error: null })
  expect((await m.loadCard()).title).toBe('Queued')
})

test('the server refusing a save shows its words', async () => {
  const m = await load()
  fake.v.answer({ data: null, error: { message: 'value too long', code: '23514' } })
  await expect(m.saveCard(row)).rejects.toThrow('value too long')
})

test('26.12 photo: read and kept on the device; a save never sends it and never loses it, online or queued', async () => {
  const m = await load()
  const { photo: _, ...typed } = row
  const photo = 'data:image/webp;base64,AAAA'
  fake.v.answer({ data: { ...row, photo }, error: null })
  expect((await m.loadCard()).photo).toBe(photo)
  fake.v.answer({ data: null, error: null })
  await m.saveCard({ ...typed, title: 'New title' })
  const sent = fake.v.calls.map((c: any) => fake.v.op(c, 'upsert')).filter(Boolean)
  expect(sent).toHaveLength(1)
  expect(JSON.stringify(sent)).not.toContain('photo')
  expect(m.peekCard()).toEqual({ ...row, title: 'New title', photo })
  setOnline(false)
  await m.saveCard({ ...typed, title: 'Offline title' })
  expect(m.peekCard()).toEqual({ ...row, title: 'Offline title', photo })
})

test('26.12 photo: anything but an image in the row is ignored', async () => {
  const m = await load()
  fake.v.answer({ data: { ...row, photo: 'https://example.com/a.jpg' }, error: null })
  expect((await m.loadCard()).photo).toBeNull()
})
