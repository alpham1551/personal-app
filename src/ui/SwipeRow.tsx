import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from './icons'

const OPEN = 'swipe:open'
const ACTS = 144 // two 72 px buttons
const MAX = 170
const SNAP = 60 // further than this opens; less springs back
let next = 0

type Props = {
  children: ComponentChildren
  /** Names the item for the buttons: "Edit Milk", "Trash Milk". */
  label: string
  onEdit: () => void
  onTrash: () => void
  /** Called when a sideways drag starts, e.g. to cancel a long-press. */
  onSwipeStart?: () => void
  class?: string
  /** The wrapper's tag: 'li' inside lists. */
  as?: 'div' | 'li'
}

/**
 * Swipe a row left (Gmail style, F7): Edit and Trash appear on its right. A short swipe springs back,
 * vertical scrolling still works (touch-action: pan-y), one row is open at a time, a tap on an open
 * row closes it. The buttons are out of the tab order while closed; every row keeps another way to edit.
 */
export function SwipeRow({ children, label, onEdit, onTrash, onSwipeStart, class: cls, as = 'div' }: Props) {
  const id = useRef(++next)
  const [open, setOpen] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; base: number; t: number; mode: 'x' | null; pid: number } | null>(null)
  const swallow = useRef(false)

  useEffect(() => {
    const other = (e: Event) => { if ((e as CustomEvent).detail !== id.current) setOpen(false) }
    window.addEventListener(OPEN, other)
    return () => window.removeEventListener(OPEN, other)
  }, [])
  const set = (v: boolean) => {
    setOpen(v)
    if (v) window.dispatchEvent(new CustomEvent(OPEN, { detail: id.current }))
  }

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, base: open ? -ACTS : 0, t: open ? -ACTS : 0, mode: null, pid: e.pointerId }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (!d.mode) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        d.mode = 'x'
        onSwipeStart?.()
        if (row.current) row.current.style.transition = 'none'
        try { row.current?.setPointerCapture(d.pid) } catch { /* not capturable */ }
      } else if (Math.abs(dy) > 8) { drag.current = null; return } else return
    }
    d.t = Math.min(0, Math.max(-MAX, d.base + dx))
    if (row.current) row.current.style.transform = `translateX(${d.t}px)`
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d || d.mode !== 'x') return
    if (row.current) { row.current.style.transition = ''; row.current.style.transform = '' }
    swallow.current = true // the click that ends a drag is not a tap
    setTimeout(() => { swallow.current = false }, 50)
    set(d.t < -SNAP)
  }
  const click = (e: MouseEvent) => {
    if (!swallow.current && !open) return
    e.preventDefault()
    e.stopPropagation()
    if (swallow.current) swallow.current = false // the drag's own click: keep the row as the drag left it
    else set(false) // a tap on an open row closes it
  }

  const act = (fn: () => void) => () => { set(false); fn() }
  const Tag = as
  return (
    <Tag class={`sw${cls ? ` ${cls}` : ''}`} onKeyDown={(e) => { if (e.key === 'Escape' && open) set(false) }}>
      <div class="sw__acts" aria-hidden={open ? undefined : 'true'}>
        <button type="button" class="sw__edit" tabIndex={open ? 0 : -1} aria-label={`Edit ${label}`} onClick={act(onEdit)}>
          <Icon name="edit" size={20} />Edit
        </button>
        <button type="button" class="sw__trash" tabIndex={open ? 0 : -1} aria-label={`Trash ${label}`} onClick={act(onTrash)}>
          <Icon name="trash" size={20} />Trash
        </button>
      </div>
      <div ref={row} class={`sw__row${open ? ' is-open' : ''}`} data-testid="swipe-row"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={click}>
        {children}
      </div>
    </Tag>
  )
}
