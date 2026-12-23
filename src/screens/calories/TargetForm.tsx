import { useEffect, useRef, useState } from 'preact/hooks'
import { saveBudget } from '../../data/meals'
import { MEALS_CHANGED } from './format'

export const MIN_TARGET = 500, MAX_TARGET = 10000

/** Whole number 500..10000, else an error message. */
export function parseTarget(s: string): number | string {
  const t = s.trim()
  if (!/^\d+$/.test(t)) return 'Target: enter a whole number'
  const n = Number(t)
  return n < MIN_TARGET || n > MAX_TARGET ? 'Target: between 500 and 10,000' : n
}

type Props = {
  target: number
  /** a fixed clock, for tests */
  now?: Date
  /** `open` = the form was still on screen (another day was not picked meanwhile). */
  onDone: (result: 'saved' | 'queued' | null, open: boolean) => void
  /** A save refused after the form had closed. */
  onLateError: (e: unknown) => void
}

/** 23.12: a new daily target. It counts from today on; earlier days keep the target they had. */
export function TargetForm({ target, now, onDone, onLateError }: Props) {
  const [text, setText] = useState(String(target))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const open = useRef(true)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
    return () => { open.current = false }
  }, [])

  async function onSubmit(e: Event) {
    e.preventDefault()
    setError('')
    const n = parseTarget(text)
    if (typeof n === 'string') { setError(n); return }
    if (n === target) { onDone(null, true); return }
    setBusy(true)
    try {
      const r = await saveBudget(n, now ?? new Date())
      window.dispatchEvent(new Event(MEALS_CHANGED))
      onDone(r, open.current)
    } catch (err) {
      if (!open.current) { onLateError(err); return }
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <form class="meal-form" onSubmit={onSubmit} aria-label="Daily target">
      <label class="meal-form__field">Daily target, from today on
        <input ref={ref} type="text" inputMode="numeric" enterKeyHint="done" autocomplete="off" value={text}
          onInput={(e) => setText((e.target as HTMLInputElement).value)} />
      </label>
      <div class="meal-form__actions">
        <button type="submit" class="btn-primary" disabled={busy}>Save</button>
        <button type="button" class="btn-secondary" disabled={busy} onClick={() => onDone(null, true)}>Cancel</button>
      </div>
      {error && <p class="alert" role="alert">{error}</p>}
    </form>
  )
}
