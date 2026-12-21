import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../data/supabase'
import { STORAGE_KEY } from '../config'
import { SignIn } from '../screens/SignIn'

type State = { status: 'loading' } | { status: 'out' } | { status: 'in'; session: Session }

/** The session supabase-js last saved, even if its access token has expired. */
function storedSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const s = raw ? JSON.parse(raw) : null
    return s && s.user && s.refresh_token ? (s as Session) : null
  } catch {
    return null
  }
}

export function AuthGate({ children }: { children: ComponentChildren }) {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let alive = true

    async function start() {
      // Offline with a saved session: open now instead of waiting ~30 s for refresh retries.
      const early = !navigator.onLine ? storedSession() : null
      if (early) setState({ status: 'in', session: early })

      const res = await supabase.auth.getSession().catch((e: unknown) => ({ data: { session: null }, error: e }))
      if (!alive) return
      if (res.data.session) return setState({ status: 'in', session: res.data.session })

      // Offline, or the refresh failed for network reasons: keep the stored session; auto-refresh recovers it online.
      const err = (res as { error?: { name?: string } }).error
      const networkProblem = !navigator.onLine || err?.name === 'AuthRetryableFetchError'
      const stored = networkProblem ? storedSession() : null
      if (stored || early) return setState({ status: 'in', session: (stored ?? early)! })
      setState({ status: 'out' })
    }
    start()

    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (!alive) return
      if (s) setState({ status: 'in', session: s })
      else if (event === 'SIGNED_OUT') setState({ status: 'out' })
    })
    return () => { alive = false; data.subscription.unsubscribe() }
  }, [])

  if (state.status === 'loading') return <div class="screen" aria-busy="true" />
  if (state.status === 'out') return <SignIn error={null} />
  return <>{children}</>
}
