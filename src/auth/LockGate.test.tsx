import { vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/preact'

const auth = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('../data/supabase', () => ({ supabase: { auth } }))
const lock = vi.hoisted(() => ({ checkFingerprint: vi.fn(), registerFingerprint: vi.fn(), fingerprintAvailable: vi.fn() }))
vi.mock('./deviceLock', async orig => ({ ...(await orig<typeof import('./deviceLock')>()), ...lock }))

import { LockGate } from './LockGate'
import { OFFER_FLAG, isSessionLive, markSessionLive, clearLoggedIn } from './session'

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
afterEach(() => vi.restoreAllMocks())

const withPasskey = () => localStorage.setItem('unlock-credential', 'AQI')

test('fingerprint asked on open', async () => {
  withPasskey(); lock.checkFingerprint.mockResolvedValue(undefined)
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(lock.checkFingerprint).toHaveBeenCalledTimes(1)
})

test('stays locked when the fingerprint fails, error verbatim', async () => {
  withPasskey(); lock.checkFingerprint.mockRejectedValue(new Error('The operation either timed out or was not allowed.'))
  render(<LockGate><Shell /></LockGate>)
  expect((await screen.findByRole('alert')).textContent).toBe('The operation either timed out or was not allowed.')
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(screen.getByRole('button', { name: 'Unlock with fingerprint' })).toBeInTheDocument()
})

test('fingerprint asked after 5 min hidden', async () => {
  withPasskey(); lock.checkFingerprint.mockResolvedValueOnce(undefined).mockReturnValueOnce(new Promise(() => {}))
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
  render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('navigation')
  setVisible('hidden')
  now.mockReturnValue(1_000_000 + 5 * 60_000)
  setVisible('visible')
  await waitFor(() => expect(lock.checkFingerprint).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('navigation')).toBeNull()
})

test('not asked after 1 min hidden', async () => {
  withPasskey(); lock.checkFingerprint.mockResolvedValue(undefined)
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
  render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('navigation')
  setVisible('hidden')
  now.mockReturnValue(1_000_000 + 60_000)
  setVisible('visible')
  expect(lock.checkFingerprint).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('navigation')).toBeInTheDocument()
})

test('use password signs out and forgets passkey', async () => {
  withPasskey(); markSessionLive(); lock.checkFingerprint.mockRejectedValue(new Error('cancelled'))
  render(<LockGate><Shell /></LockGate>)
  fireEvent.click(await screen.findByRole('button', { name: 'Use password' }))
  await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' }))
  expect(localStorage.getItem('unlock-credential')).toBeNull()
  expect(isSessionLive()).toBe(false)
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
