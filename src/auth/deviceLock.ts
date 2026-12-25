// One-time fingerprint setup with the browser's passkey support (WebAuthn, platform authenticator).
// 25.12: a device that has it stays logged in and is never asked again. It marks the device as the
// owner's; it is not a lock and not encryption.
const KEY = 'unlock-credential'
/** The setup page has been shown on this device; it never comes back by itself. */
const OFFERED_KEY = 'fingerprint-offered'

const toB64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

export function hasFingerprint(): boolean {
  return !!localStorage.getItem(KEY)
}

export function wasOffered(): boolean {
  return !!localStorage.getItem(OFFERED_KEY)
}

export function markOffered(): void {
  localStorage.setItem(OFFERED_KEY, '1')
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
