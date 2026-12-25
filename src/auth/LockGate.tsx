import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { supabase } from '../data/supabase'
import { fingerprintAvailable, hasFingerprint, markOffered, registerFingerprint, wasOffered } from './deviceLock'
import { OFFER_FLAG, isSessionLive } from './session'

type State = 'starting' | 'setup' | 'open' | 'leaving'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Runs only while signed in. A device with the fingerprint set up stays logged in and is never asked again. Otherwise: this browser session only. */
export function LockGate({ children }: { children: ComponentChildren }) {
  const [state, setState] = useState<State>('starting')
  const [error, setError] = useState<string | null>(null)

  async function setUp() {
    setError(null)
    try {
      await registerFingerprint()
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
      if (hasFingerprint()) return setState('open')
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
    return () => { alive = false }
  }, [])

  if (state === 'open') return <>{children}</>
  if (state !== 'setup') return <div class="screen" aria-busy="true" />

  return (
    <main class="screen sign-in">
      <h1 class="sign-in__title">Fingerprint<span class="sign-in__cursor">_</span></h1>
      <p class="lock__text">Confirm once and this device stays logged in.</p>
      <button type="button" class="btn-primary" onClick={setUp}>Set up fingerprint</button>
      <button type="button" class="btn-secondary" onClick={skipSetup}>Not now</button>
      {error && <p role="alert" class="alert">{error}</p>}
    </main>
  )
}
