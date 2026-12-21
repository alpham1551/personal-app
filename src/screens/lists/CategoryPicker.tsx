import './groceries.css'
import { useEffect, useRef } from 'preact/hooks'

type Props = {
  /** The typed name, shown above the choices. */
  name: string
  title: string
  options: { id: string; label: string }[]
  onPick: (id: string) => void
  onClose: () => void
}

/**
 * 20.12 round 4: after Enter on a new name, one tap on a choice saves it (no Confirm).
 * Groceries: its category. Escape, × or the backdrop cancels.
 */
export function CategoryPicker({ name, title, options, onPick, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('.groc-pick__opt')?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={panel} class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="groc-pick-title">
        <div class="sheet__head">
          <h2 id="groc-pick-title" class="sheet__title">{title}</h2>
          <button type="button" class="sheet__close" aria-label="Cancel" onClick={onClose}>×</button>
        </div>
        <p class="groc-pick__name">{name}</p>
        <div class="groc-pick" role="group" aria-label={`${title} ${name}`}>
          {options.map((o) => (
            <button key={o.id} type="button" class="groc-pick__opt" onClick={() => onPick(o.id)}
              // The Enter that opened the sheet, held down, must not pick the first choice by key repeat.
              onKeyDown={(e) => { if (e.repeat) e.preventDefault() }}>{o.label}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
