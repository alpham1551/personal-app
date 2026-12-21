import { vi } from 'vitest'
import { render, screen, act } from '@testing-library/preact'

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn((_cb: (e: string, s: unknown) => void) => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
}))
vi.mock('../data/supabase', () => ({ supabase: { auth } }))

import { AuthGate } from './AuthGate'
import { STORAGE_KEY } from '../config'

const Shell = () => <nav aria-label="Sections" />
const stored = () => localStorage.setItem(STORAGE_KEY, JSON.stringify({ access_token: 'old', refresh_token: 'r', expires_at: 1, user: { id: 'u1' } }))
const networkError = { data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' } }

beforeEach(() => { vi.clearAllMocks(); localStorage.clear() })
afterEach(() => vi.restoreAllMocks())

test('signed out shows the login form', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null } })
  render(<AuthGate><Shell /></AuthGate>)
  expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  expect(screen.queryByRole('navigation')).toBeNull()
})

test('signed in shows shell', async () => {
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  render(<AuthGate><Shell /></AuthGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
})

test('sign-out event returns to the login form', async () => {
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  render(<AuthGate><Shell /></AuthGate>)
  await screen.findByRole('navigation')
  const cb = auth.onAuthStateChange.mock.calls[0][0]
  act(() => cb('SIGNED_OUT', null))
  expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
})

test('offline with a stored session opens the shell', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  stored()
  auth.getSession.mockResolvedValue(networkError)
  render(<AuthGate><Shell /></AuthGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
})

test('offline with a stored session opens at once, without waiting for refresh', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  stored()
  auth.getSession.mockReturnValue(new Promise(() => {}))
  render(<AuthGate><Shell /></AuthGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
})

test('offline without a stored session shows the login form', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  auth.getSession.mockResolvedValue(networkError)
  render(<AuthGate><Shell /></AuthGate>)
  expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
})
