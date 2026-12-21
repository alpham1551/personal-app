import { useEffect, useRef, useState } from 'preact/hooks'

export const UNDO_MS = 5000

/**
 * The "Undo" line after a Trash (F7, Q13): stays 5 seconds above the bottom bar. `offer(text, undo)`
 * shows it; a newer offer replaces an older one. Returns the line to render.
 */
export function useUndo() {
  const [u, setU] = useState<{ text: string; undo: () => void } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const offer = (text: string, undo: () => void) => {
    clearTimeout(timer.current)
    setU({ text, undo })
    timer.current = setTimeout(() => setU(null), UNDO_MS)
  }
  const line = u && (
    <p class="today__undo undo-line" role="status">{u.text} · <button type="button" class="today__undo-btn"
      onClick={() => { clearTimeout(timer.current); setU(null); u.undo() }}>Undo</button></p>
  )
  return [offer, line] as const
}
