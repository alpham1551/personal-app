import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { TodoCategory } from '../../data/todos'
import { Icon, type IconName } from '../../ui/icons'
import { kindLabels, TODO_CATEGORIES } from '../../lists/todos'
import { loadSettings, partnerLabel, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { useSaved } from '../../data/useSaved'

/** Health-style colour per list: a round tile with a white glyph (21.12). */
export const KIND_LOOK: Record<TodoCategory, { icon: IconName; color: string }> = {
  Task: { icon: 'check', color: '#1666E0' },
  Partner: { icon: 'chat', color: '#E0245E' },
  Recommendation: { icon: 'star', color: '#E07A0B' },
}

type Props = {
  /** The typed title, shown above the choices. */
  name: string
  /** The add bar: the card drops down right under it. */
  anchor: { current: HTMLElement | null }
  onPick: (c: TodoCategory) => void
  onClose: () => void
}

/**
 * 21.12: after Enter, the choice drops down under the add bar (was a bottom sheet). One tap saves.
 * Escape, Cancel or a tap outside cancels; arrow keys move between the 3 choices.
 * 21.12: icons only, in one row; the list name is the button's label for screen readers and the tooltip.
 */
export function TodoKindPicker({ name, anchor, onPick, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const KIND_LABEL = kindLabels(partnerLabel(settings ?? peekSettings()))
  const [top, setTop] = useState<number | null>(null)

  // Sit 8 px under the bar; follow it when the keyboard closes or the page scrolls.
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect()
      if (r) setTop(Math.round(r.bottom + 8))
    }
    place()
    // On a short screen, scroll so the whole card clears the bottom bar.
    const r = anchor.current?.getBoundingClientRect()
    const h = panel.current?.offsetHeight ?? 0
    const room = window.innerHeight - 104
    if (r && h && r.bottom + 8 + h > room) window.scrollBy({ top: r.bottom + 8 + h - room })
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
    }
  }, [])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('.kind__opt')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose()
      const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight'
      if (!fwd && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft') return
      const opts = [...(panel.current?.querySelectorAll<HTMLElement>('.kind__opt') ?? [])]
      const i = opts.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      opts[(i + (fwd ? 1 : opts.length - 1)) % opts.length]?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  return (
    <div class="kind" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={panel} class="kind__panel" role="dialog" aria-modal="true" aria-labelledby="kind-title"
        style={top == null ? undefined : { top: `${top}px` }}>
        <div class="kind__head">
          <h2 id="kind-title" class="kind__title">What is it?</h2>
          <button type="button" class="kind__cancel" onClick={onClose}>Cancel</button>
        </div>
        <p class="kind__name">{name}</p>
        <div class="kind__list" role="group" aria-label={`What is it? ${name}`}>
          {TODO_CATEGORIES.map((c) => (
            <button key={c} type="button" class="kind__opt" style={{ '--kind': KIND_LOOK[c].color }} onClick={() => onPick(c)}
              aria-label={KIND_LABEL[c]} title={KIND_LABEL[c]}
              // The Enter that opened the card, held down, must not pick the first choice by key repeat.
              onKeyDown={(e) => { if (e.repeat) e.preventDefault() }}>
              <span class="kind__tile" aria-hidden="true"><Icon name={KIND_LOOK[c].icon} size={26} /></span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
