import { useEffect, useRef } from 'preact/hooks'

/** Long-press this long (phone) opens Edit; right-click does it on the laptop. */
export const LONG_PRESS_MS = 500
/** A finger that moves further than this is scrolling, not pressing. */
const MOVE_PX = 10

/**
 * Long-press (phone) or right-click (laptop) on an element marked with `attr` calls onHold with its value.
 * One set of handlers on the parent. Call release() when the pop-up closes.
 */
export function useHold(attr: string, onHold: (id: string) => void) {
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null)
  /** Set when a long-press opened Edit: the click that ends the press must do nothing. */
  const opened = useRef(false)
  useEffect(() => () => { if (press.current) clearTimeout(press.current.timer) }, [])
  const idOf = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.(`[${attr}]`)?.getAttribute(attr) ?? null
  const cancel = () => { if (press.current) { clearTimeout(press.current.timer); press.current = null } }
  const holdProps = {
    onPointerDown: (ev: PointerEvent) => {
      opened.current = false
      if (ev.button > 0) return // right or middle button: the context menu handles it
      const id = idOf(ev.target)
      if (!id) return
      cancel()
      press.current = {
        x: ev.clientX, y: ev.clientY,
        timer: setTimeout(() => { press.current = null; opened.current = true; navigator.vibrate?.(15); onHold(id) }, LONG_PRESS_MS),
      }
    },
    onPointerMove: (ev: PointerEvent) => {
      const p = press.current
      if (p && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > MOVE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (ev: MouseEvent) => {
      const id = idOf(ev.target)
      if (!id) return
      ev.preventDefault()
      cancel()
      if (!opened.current) { opened.current = true; onHold(id) }
    },
    onClickCapture: (ev: MouseEvent) => { if (opened.current) { ev.preventDefault(); ev.stopPropagation(); opened.current = false } },
  }
  return { holdProps, release: () => { opened.current = false } }
}
