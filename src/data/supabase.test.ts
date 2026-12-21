import { vi } from 'vitest'

const createClient = vi.hoisted(() => vi.fn(() => ({})))
vi.mock('@supabase/supabase-js', () => ({ createClient }))

test('client persists session', async () => {
  const { SUPABASE_URL } = await import('../config')
  await import('./supabase')
  expect(createClient).toHaveBeenCalledTimes(1)
  const [url, key, opts] = createClient.mock.calls[0] as unknown as [string, string, any]
  expect(url).toBe(SUPABASE_URL)
  expect(key).toMatch(/^sb_publishable_/)
  expect(opts.auth).toMatchObject({ persistSession: true, autoRefreshToken: true, detectSessionInUrl: false })
})
