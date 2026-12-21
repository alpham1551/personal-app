// Fingerprint lock with the browser's passkey support (WebAuthn, platform authenticator).
// Verification happens on the device; this is a screen lock, not encryption.

const KEY = 'unlock-credential'
export const LOCK_AFTER_MS = 5 * 60_000

const toB64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64 = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(b, c => c.charCodeAt(0)).buffer
}
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

export function needsUnlock(hiddenAt: number | null, now: number): boolean {
  return hiddenAt !== null && now - hiddenAt >= LOCK_AFTER_MS
}

export function hasFingerprint(): boolean {
  return !!localStorage.getItem(KEY)
}

export function forgetFingerprint(): void {
  localStorage.removeItem(KEY)
}

export async function fingerprintAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}

export async function registerFingerprint(): Promise<void> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { id: location.hostname, name: 'Life App' },
      user: { id: random(16), name: 'Life App', displayName: 'Life App' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Fingerprint setup did not return a result')
  localStorage.setItem(KEY, toB64(cred.rawId))
}

export async function checkFingerprint(): Promise<void> {
  const id = localStorage.getItem(KEY)
  if (!id) throw new Error('No fingerprint set up on this device')
  const res = await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: fromB64(id) }],
      userVerification: 'required',
      timeout: 60_000,
    },
  })
  if (!res) throw new Error('Fingerprint check did not return a result')
}
