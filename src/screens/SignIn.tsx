import { useState } from 'preact/hooks'
import { supabase } from '../data/supabase'
import { clearLoggedIn, markLoggedIn } from '../auth/session'
import { normalizeEmail } from '../auth/email'

export const OFFLINE_LOGIN = 'Offline: logging in needs a connection'

export function SignIn({ error }: { error: string | null }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState<string | null>(error)
  const [busy, setBusy] = useState(false)

  async function logIn(e: Event) {
    e.preventDefault()
    if (!navigator.onLine) return setMessage(OFFLINE_LOGIN)
    setBusy(true)
    setMessage(null)
    // Marked BEFORE the call: supabase-js announces SIGNED_IN before signInWithPassword resolves,
    // and the lock signs out any session that is not marked for this browser session.
    markLoggedIn()
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password })
      if (error) {
        clearLoggedIn()
        setMessage(error.message)
      }
    } catch (err) {
      clearLoggedIn()
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main class="screen sign-in">
      <h1 class="sign-in__title">Life App<span class="sign-in__cursor">_</span></h1>
      <form class="sign-in__form" onSubmit={logIn}>
        <label class="field">
          <span class="field__label">Email</span>
          <input type="email" name="email" autocomplete="username" inputMode="email" required
            value={email} onInput={e => setEmail((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          <span class="field__label">Password</span>
          <input type="password" name="password" autocomplete="current-password" required
            value={password} onInput={e => setPassword((e.target as HTMLInputElement).value)} />
        </label>
        <button type="submit" class="btn-primary" disabled={busy}>Log in</button>
      </form>
      {message && <p role="alert" class="alert">{message}</p>}
    </main>
  )
}
