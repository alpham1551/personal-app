import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { supabase } from '../data/supabase'
import {
  checkFingerprint, fingerprintAvailable, forgetFingerprint, hasFingerprint, markOffered, markUnlocked, needsUnlock, registerFingerprint,
  wasOffered,
} from './deviceLock'
import { OFFER_FLAG, clearLoggedIn, isSessionLive } from './session'

type State = 'starting' | 'locked' | 'checking' | 'setup' | 'open' | 'leaving'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Runs only while signed in. Phone with a passkey: fingerprint (or password) once a day, on the first open or return of the day. Otherwise: this browser session only. */
export function LockGate({ children }: { children: ComponentChildren }) {
  const [state, setState] = useState<State>('starting')
  const [error, setError] = useState<string | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const busy = useRef(false)

  async function unlock() {
    if (busy.current) return
    busy.current = true
    setError(null)
    setState('checking')
    try {
      await checkFingerprint()
      markUnlocked()
      setState('open')
    } catch (e) {
      setError(message(e))
      setState('locked')
    } finally {
      busy.current = false
    }
  }

  async function usePassword() {
    setState('leaving')
    forgetFingerprint()
    clearLoggedIn()
    await supabase.auth.signOut({ scope: 'local' })
  }

  async function setUp() {
    setError(null)
    try {
      await registerFingerprint()
      markUnlocked()
      sessionStorage.removeItem(OFFER_FLAG)
      setState('open')
    } catch (e) {
      setError(message(e))
    }
  }

  function skipSetup() {
    sessionStorage.removeItem(OFFER_FLAG)
    setState('open')
  }

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (hasFingerprint()) return needsUnlock() ? unlock() : setState('open')
      if (!isSessionLive()) {
        setState('leaving')
        await supabase.auth.signOut({ scope: 'local' })
        return
      }
      const offer = !!sessionStorage.getItem(OFFER_FLAG) && !wasOffered() && (await fingerprintAvailable())
      if (!alive) return
      if (offer) markOffered()
      setState(offer ? 'setup' : 'open')
    })()

    const onVisibility = () => {
      // Only from 'open': the fingerprint prompt itself can hide the page, and must not ask again when it closes.
      if (document.visibilityState === 'visible' && stateRef.current === 'open' && hasFingerprint() && needsUnlock()) unlock()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisibility) }
  }, [])

  if (state === 'open') return <>{children}</>
  if (state === 'starting' || state === 'leaving') return <div class="screen" aria-busy="true" />

  if (state === 'setup') {
    return (
      <main class="screen sign-in">
        <h1 class="sign-in__title">Fingerprint<span class="sign-in__cursor">_</span></h1>
        <p class="lock__text">Open the app with your fingerprint from now on.</p>
        <button type="button" class="btn-primary" onClick={setUp}>Set up fingerprint</button>
        <button type="button" class="btn-secondary" onClick={skipSetup}>Not now</button>
        {error && <p role="alert" class="alert">{error}</p>}
      </main>
    )
  }

  return (
    <main class="screen sign-in">
      <h1 class="sign-in__title">Locked<span class="sign-in__cursor">_</span></h1>
      <button type="button" class="btn-primary" onClick={unlock} disabled={state === 'checking'}>Unlock with fingerprint</button>
      <button type="button" class="btn-secondary" onClick={usePassword}>Use password</button>
      {error && <p role="alert" class="alert">{error}</p>}
    </main>
  )
}
