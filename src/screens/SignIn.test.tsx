import { vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/preact'

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn() }))
vi.mock('../data/supabase', () => ({ supabase: { auth } }))

import { SignIn } from './SignIn'

beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.restoreAllMocks())

function fill(email: string, password: string) {
  fireEvent.input(screen.getByLabelText('Email'), { target: { value: email } })
  fireEvent.input(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
}

test('password login calls supabase', async () => {
  auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
  render(<SignIn error={null} />)
  fill('owner@example.com', 'pw-123')
  await waitFor(() => expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'owner@example.com', password: 'pw-123' }))
  expect(screen.queryByRole('alert')).toBeNull()
})

test('login error shown verbatim', async () => {
  auth.signInWithPassword.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials' } })
  render(<SignIn error={null} />)
  fill('other@example.com', 'nope')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Invalid login credentials'))
})

test('offline login blocked', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  render(<SignIn error={null} />)
  fill('owner@example.com', 'pw-123')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Offline: logging in needs a connection'))
  expect(auth.signInWithPassword).not.toHaveBeenCalled()
})

test('error passed in is shown', () => {
  render(<SignIn error="Fingerprint not available" />)
  expect(screen.getByRole('alert').textContent).toBe('Fingerprint not available')
})

test('fields are set up for password managers', () => {
  render(<SignIn error={null} />)
  expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username')
  expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
})

test('successful login marks this browser session and offers fingerprint setup', async () => {
  const { isSessionLive, OFFER_FLAG, clearLoggedIn } = await import('../auth/session')
  clearLoggedIn()
  sessionStorage.clear()
  auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
  render(<SignIn error={null} />)
  fill('owner@example.com', 'pw-123')
  await waitFor(() => expect(isSessionLive()).toBe(true))
  expect(sessionStorage.getItem(OFFER_FLAG)).toBe('1')
})

test('session is marked before supabase announces the login (no sign-out race)', async () => {
  const { isSessionLive, clearLoggedIn } = await import('../auth/session')
  clearLoggedIn()
  sessionStorage.clear()
  let flagDuringCall: string | null = null
  auth.signInWithPassword.mockImplementation(async () => { flagDuringCall = isSessionLive() ? '1' : null; return { data: {}, error: null } })
  render(<SignIn error={null} />)
  fill('owner@example.com', 'pw-123')
  await waitFor(() => expect(auth.signInWithPassword).toHaveBeenCalled())
  expect(flagDuringCall).toBe('1')
})

test('failed login leaves no session mark', async () => {
  const { isSessionLive, OFFER_FLAG, clearLoggedIn } = await import('../auth/session')
  clearLoggedIn()
  sessionStorage.clear()
  auth.signInWithPassword.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials' } })
  render(<SignIn error={null} />)
  fill('other@example.com', 'nope')
  await screen.findByRole('alert')
  expect(isSessionLive()).toBe(false)
  expect(sessionStorage.getItem(OFFER_FLAG)).toBeNull()
})

test('autofilled dotted Gmail address is sent in the account form', async () => {
  auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
  render(<SignIn error={null} />)
  fill('Sample.Person+app@Gmail.com', 'pw-123')
  await waitFor(() => expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'sampleperson@gmail.com', password: 'pw-123' }))
})
