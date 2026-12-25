import { vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/preact'

const auth = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('../data/supabase', () => ({ supabase: { auth } }))
const lock = vi.hoisted(() => ({ registerFingerprint: vi.fn(), fingerprintAvailable: vi.fn() }))
vi.mock('./deviceLock', async orig => ({ ...(await orig<typeof import('./deviceLock')>()), ...lock }))

import { LockGate } from './LockGate'
import { OFFER_FLAG, markLoggedIn, markSessionLive, clearLoggedIn } from './session'

const Shell = () => <nav aria-label="Sections" />
let visibility = 'visible'
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
const setVisible = (v: string) => act(() => { visibility = v; document.dispatchEvent(new Event('visibilitychange')) })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear(); sessionStorage.clear(); clearLoggedIn(); visibility = 'visible'
  lock.fingerprintAvailable.mockResolvedValue(true)
  auth.signOut.mockResolvedValue({ error: null })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const withPasskey = () => localStorage.setItem('unlock-credential', 'AQI')

test('25.12: with the fingerprint set up the app opens by itself, on a new browser session, days later, and on return', async () => {
  const get = vi.fn()
  vi.stubGlobal('navigator', { ...navigator, credentials: { get } })
  withPasskey()
  localStorage.setItem('unlocked-day', '2026-12-21') // left behind by the once-a-day lock
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  setVisible('hidden'); setVisible('visible')
  expect(screen.getByRole('navigation')).toBeInTheDocument()
  expect(get).not.toHaveBeenCalled()
  expect(auth.signOut).not.toHaveBeenCalled()
})

test('no passkey and a new browser session: signed out, shell hidden', async () => {
  render(<LockGate><Shell /></LockGate>)
  await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' }))
  expect(screen.queryByRole('navigation')).toBeNull()
})

test('no passkey, same browser session: shell open', async () => {
  markSessionLive()
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(auth.signOut).not.toHaveBeenCalled()
})

test('offers fingerprint setup right after login', async () => {
  markSessionLive(); sessionStorage.setItem(OFFER_FLAG, '1')
  lock.registerFingerprint.mockResolvedValue(undefined)
  render(<LockGate><Shell /></LockGate>)
  fireEvent.click(await screen.findByRole('button', { name: 'Set up fingerprint' }))
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(lock.registerFingerprint).toHaveBeenCalledTimes(1)
  expect(sessionStorage.getItem(OFFER_FLAG)).toBeNull()
})

test('no setup offer where the web cannot use a fingerprint', async () => {
  markSessionLive(); sessionStorage.setItem(OFFER_FLAG, '1')
  lock.fingerprintAvailable.mockResolvedValue(false)
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Set up fingerprint' })).toBeNull()
})

test('a new tab in the same browser session stays logged in', async () => {
  markSessionLive()
  sessionStorage.clear() // a new tab starts with empty sessionStorage
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(auth.signOut).not.toHaveBeenCalled()
})

/** A new browser session with a fresh password login, on a device that keeps its localStorage. */
const logInAgain = () => { clearLoggedIn(); sessionStorage.clear(); markLoggedIn() }

test('25.12: the setup page shows once per device: after "Not now" a later login goes straight in', async () => {
  markLoggedIn()
  const first = render(<LockGate><Shell /></LockGate>)
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  first.unmount()
  logInAgain()
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Set up fingerprint' })).toBeNull()
})

test('25.12: closing the setup page without an answer also counts as shown', async () => {
  markLoggedIn()
  const first = render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('button', { name: 'Set up fingerprint' })
  first.unmount()
  logInAgain()
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
})
