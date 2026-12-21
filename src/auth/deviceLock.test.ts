import { vi } from 'vitest'
import { needsUnlock, registerFingerprint, checkFingerprint, hasFingerprint, forgetFingerprint, LOCK_AFTER_MS } from './deviceLock'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

test('lock after 5 minutes away', () => {
  expect(LOCK_AFTER_MS).toBe(5 * 60_000)
  expect(needsUnlock(null, 10_000_000)).toBe(false)
  expect(needsUnlock(0, 60_000)).toBe(false)
  expect(needsUnlock(0, 5 * 60_000)).toBe(true)
})

test('register stores the credential and asks for the platform authenticator with verification', async () => {
  const create = vi.fn().mockResolvedValue({ rawId: new Uint8Array([1, 2, 3]).buffer })
  vi.stubGlobal('navigator', { ...navigator, credentials: { create } })
  await registerFingerprint()
  const pk = create.mock.calls[0][0].publicKey
  expect(pk.authenticatorSelection).toMatchObject({ authenticatorAttachment: 'platform', userVerification: 'required' })
  expect(pk.rp.id).toBe(location.hostname)
  expect(JSON.stringify(pk.user)).not.toMatch(/@/)
  expect(hasFingerprint()).toBe(true)
})

test('check asks for this credential with verification; forget removes it', async () => {
  const create = vi.fn().mockResolvedValue({ rawId: new Uint8Array([9, 8]).buffer })
  const get = vi.fn().mockResolvedValue({})
  vi.stubGlobal('navigator', { ...navigator, credentials: { create, get } })
  await registerFingerprint()
  await checkFingerprint()
  const pk = get.mock.calls[0][0].publicKey
  expect(pk.userVerification).toBe('required')
  expect(Array.from(new Uint8Array(pk.allowCredentials[0].id))).toEqual([9, 8])
  forgetFingerprint()
  expect(hasFingerprint()).toBe(false)
})

test('check fails when the browser returns nothing', async () => {
  vi.stubGlobal('navigator', { ...navigator, credentials: { get: vi.fn().mockResolvedValue(null) } })
  localStorage.setItem('unlock-credential', 'AQI')
  await expect(checkFingerprint()).rejects.toThrow('Fingerprint check did not return a result')
})
