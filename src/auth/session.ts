import { clearUnlocked, markUnlocked } from './deviceLock'

/**
 * "Logged in during this browser session": a session cookie (no expiry), shared by every tab
 * and window, cleared when the browser closes. sessionStorage would be per tab.
 */
const COOKIE = 'session-live'
/** Set at password login: offer fingerprint setup right after, in that tab, if this device was never offered it. */
export const OFFER_FLAG = 'offer-fingerprint'

const secure = () => (location.protocol === 'https:' ? '; Secure' : '')

export function isSessionLive(): boolean {
  return document.cookie.split(';').some(c => c.trim() === `${COOKIE}=1`)
}

export function markSessionLive(): void {
  document.cookie = `${COOKIE}=1; path=/; SameSite=Strict${secure()}`
}

export function markLoggedIn(): void {
  markSessionLive()
  markUnlocked() // the password counts as today's unlock
  sessionStorage.setItem(OFFER_FLAG, '1')
}

export function clearLoggedIn(): void {
  document.cookie = `${COOKIE}=; path=/; Max-Age=0; SameSite=Strict${secure()}`
  sessionStorage.removeItem(OFFER_FLAG)
  clearUnlocked()
}
