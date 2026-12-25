import { vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/preact'

const auth = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('../data/supabase', () => ({ supabase: { auth } }))
const lock = vi.hoisted(() => ({ checkFingerprint: vi.fn(), registerFingerprint: vi.fn(), fingerprintAvailable: vi.fn() }))
vi.mock('./deviceLock', async orig => ({ ...(await orig<typeof import('./deviceLock')>()), ...lock }))

import { LockGate } from './LockGate'
import { OFFER_FLAG, isSessionLive, markLoggedIn, markSessionLive, clearLoggedIn } from './session'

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
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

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

const at = (iso: string) => vi.setSystemTime(new Date(iso))

test('21.12: asked once a day: a reload and hours in the background the same day do not ask', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); at('2026-12-21T07:00:00+02:00')
  withPasskey(); lock.checkFingerprint.mockResolvedValue(undefined)
  const first = render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('navigation')
  setVisible('hidden')
  at('2026-12-21T23:50:00+02:00')
  setVisible('visible')
  expect(screen.getByRole('navigation')).toBeInTheDocument()
  first.unmount()
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(lock.checkFingerprint).toHaveBeenCalledTimes(1)
})

test('21.12: asked again on the first return of the next day', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); at('2026-12-21T23:50:00+02:00')
  withPasskey(); lock.checkFingerprint.mockResolvedValueOnce(undefined).mockReturnValueOnce(new Promise(() => {}))
  render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('navigation')
  setVisible('hidden')
  at('2026-12-22T00:05:00+02:00')
  setVisible('visible')
  await waitFor(() => expect(lock.checkFingerprint).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('navigation')).toBeNull()
})

test('21.12: a failed fingerprint does not count as unlocked, and the prompt closing does not ask by itself', async () => {
  withPasskey(); lock.checkFingerprint.mockRejectedValue(new Error('cancelled'))
  const first = render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('alert')
  setVisible('hidden'); setVisible('visible')
  expect(lock.checkFingerprint).toHaveBeenCalledTimes(1)
  first.unmount()
  render(<LockGate><Shell /></LockGate>)
  await screen.findByRole('alert')
  expect(lock.checkFingerprint).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('navigation')).toBeNull()
})

test('21.12: a password login counts for the day; a refused login does not', async () => {
  withPasskey(); lock.checkFingerprint.mockReturnValue(new Promise(() => {}))
  markLoggedIn(); sessionStorage.clear()
  const first = render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('navigation')).toBeInTheDocument()
  expect(lock.checkFingerprint).not.toHaveBeenCalled()
  first.unmount()
  clearLoggedIn()
  render(<LockGate><Shell /></LockGate>)
  await waitFor(() => expect(lock.checkFingerprint).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('navigation')).toBeNull()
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

test('25.12: "Use password" drops the fingerprint, so the next login may offer it once more', async () => {
  withPasskey(); localStorage.setItem('fingerprint-offered', '1')
  lock.checkFingerprint.mockRejectedValue(new Error('cancelled'))
  const first = render(<LockGate><Shell /></LockGate>)
  fireEvent.click(await screen.findByRole('button', { name: 'Use password' }))
  await waitFor(() => expect(auth.signOut).toHaveBeenCalled())
  first.unmount()
  logInAgain()
  render(<LockGate><Shell /></LockGate>)
  expect(await screen.findByRole('button', { name: 'Set up fingerprint' })).toBeInTheDocument()
})
