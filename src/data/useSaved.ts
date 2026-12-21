import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

type Update<T> = T | null | ((cur: T | null) => T | null)

/**
 * Shows the copy saved on this device at once, then refreshes it from the server: on mount, when
 * `key` changes, when one of `events` fires on window and when the app comes back to the front.
 * An event also repaints from the device copy first, so a change made elsewhere shows without waiting.
 * A failed refresh keeps what is shown and reports the error. Events that arrive while a refresh
 * is running are answered by one more refresh, not one each.
 */
export function useSaved<T>(peek: () => T | null, load: () => Promise<T>, key: string, events: string[] = []): {
  data: T | null
  error: string
  set: (next: Update<T>) => void
} {
  const saved = useMemo(peek, [key])
  const [fresh, setFresh] = useState<{ key: string; data: T | null } | null>(null)
  const [error, setError] = useState('')
  const loadRef = useRef(load)
  loadRef.current = load
  const peekRef = useRef(peek)
  peekRef.current = peek
  const data = fresh?.key === key ? fresh.data : saved

  useEffect(() => {
    let live = true
    let running = false
    let again = false
    setError('')
    const refresh = async () => {
      if (running) { again = true; return }
      running = true
      do {
        again = false
        try {
          const d = await loadRef.current()
          if (live) { setError(''); setFresh({ key, data: d }) }
        } catch (e) {
          if (live) setError(e instanceof Error ? e.message : String(e))
        }
      } while (again && live)
      running = false
    }
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    const onChange = () => {
      const onDevice = peekRef.current()
      if (onDevice !== null) setFresh({ key, data: onDevice })
      void refresh()
    }
    void refresh()
    for (const name of events) window.addEventListener(name, onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      for (const name of events) window.removeEventListener(name, onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key])

  const set = (next: Update<T>) => setFresh((cur) => {
    const now = cur?.key === key ? cur.data : saved
    return { key, data: typeof next === 'function' ? (next as (c: T | null) => T | null)(now) : next }
  })

  return { data, error, set }
}
