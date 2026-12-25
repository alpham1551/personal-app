import { vi } from 'vitest'
import { registerFingerprint, hasFingerprint } from './deviceLock'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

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
