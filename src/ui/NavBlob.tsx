import { useLayoutEffect, useRef } from 'preact/hooks'

/** The circle at rest (px), and how thin the capsule may get while it is stretched. */
const SIZE = 48, THIN = 26
type Edge = { x: number; v: number }
/** One step of a damped spring towards `to`. */
const pull = (e: Edge, to: number, k: number, c: number, dt: number) => { e.v += ((to - e.x) * k - e.v * c) * dt; e.x += e.v * dt }

/**
 * 26.12: the one blue circle behind the current button (was: a circle per button, growing in place). On a
 * change its front runs ahead and its back follows, so it stretches into a capsule and closes to a circle
 * on the new button. A tap during a move carries on from where it is.
 */
export function NavBlob({ index }: { index: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const front = useRef<Edge>({ x: 0, v: 0 }), back = useRef<Edge>({ x: 0, v: 0 })
  const placed = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current!
    let raf = 0, last = 0
    const target = () => {
      const link = el.parentElement!.querySelectorAll<HTMLElement>('.bottom-bar__link')[index]
      return link.offsetLeft + link.offsetWidth / 2
    }
    const draw = () => {
      const a = Math.min(front.current.x, back.current.x), gap = Math.abs(front.current.x - back.current.x)
      const h = Math.max(THIN, SIZE - gap * 0.16)
      el.style.left = `${a - SIZE / 2}px`
      el.style.width = `${gap + SIZE}px`
      el.style.height = `${h}px`
      el.style.marginBottom = `${(SIZE - h) / 2}px`
    }
    const settle = () => {
      cancelAnimationFrame(raf)
      const x = target()
      front.current = { x, v: 0 }
      back.current = { x, v: 0 }
      draw()
    }
    const step = (now: number) => {
      // A slow frame (a heavy screen opening) slows the move down instead of skipping it.
      const dt = Math.min(0.032, (now - last) / 1000) / 4, to = target()
      last = now
      for (let i = 0; i < 4; i++) { pull(front.current, to, 420, 36, dt); pull(back.current, to, 150, 23, dt) }
      const moving = [front.current, back.current].some((e) => Math.abs(e.x - to) > 0.2 || Math.abs(e.v) > 4)
      if (!moving) { settle(); return }
      draw()
      raf = requestAnimationFrame(step)
    }
    if (!placed.current || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) settle()
    else { last = performance.now(); raf = requestAnimationFrame(step) }
    placed.current = true
    window.addEventListener('resize', settle)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', settle) }
  }, [index])

  return <span ref={ref} class="bottom-bar__blob" aria-hidden="true" data-testid="nav-blob" />
}
