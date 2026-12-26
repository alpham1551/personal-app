import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { MONTHS } from '../../friends/friends'

/** The profile's small edit sheets (20.12): focus starts on the first field; Escape, × or the backdrop closes without saving. */
export function EditSheet({ id, title, onClose, children }: { id: string; title: string; onClose: () => void; children: ComponentChildren }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    // A sheet that starts with buttons marks one, so the keyboard does not open on a later, optional box.
    const start = panel.current?.querySelector<HTMLElement>('[data-autofocus="true"]') ?? panel.current?.querySelector<HTMLElement>('input, textarea, select')
    start?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])
  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={panel} class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby={id}>
        <div class="sheet__head">
          <h2 id={id} class="sheet__title">{title}</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** "12 Oct 2026" from yyyy-mm-dd (day, month, year). */
export function dayMonthYear(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
}
