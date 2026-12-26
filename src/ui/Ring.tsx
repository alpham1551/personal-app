import { Icon, type IconName } from './icons'

type Props = {
  share: number
  /** 44 = the small rings (F3: 7 Life energy checks in one row). */
  size: 44 | 58 | 64 | 78
  icon: IconName
  /** White unless set. */
  iconColor?: string
  label: string
  sub: string
  href?: string
  onClick?: () => void
  pressed?: boolean
  /** Name of the button or link, when it should differ from the visible label. */
  name?: string
  /** Marks the button for useHold: long-press edits it. */
  holdId?: string
  /** A small pencil on the ring: one more tap edits it. */
  editable?: boolean
}

/**
 * Progress ring: fill = share done. One conic gradient black → yellow → blue, so the tip's colour
 * shows the stage; a dot rides the tip. Animated on mount (see .ring__disc in global.css).
 * 20.12 rebuild: track, line and dot all hang off the disc's one centre. The line is a masked band,
 * the dot sits on an arm that turns around that centre, so its middle is always the line's end.
 */
export function Ring({ share, size, icon, iconColor, label, sub, href, onClick, pressed, name, holdId, editable }: Props) {
  const pct = Math.round(Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0)) * 100)
  const body = (
    <>
      <span class="ring__disc" role="img" aria-label={`${label}: ${pct}%`} style={`width: ${size}px; height: ${size}px; --p: ${pct}`}>
        <span class="ring__arc" />
        <span class="ring__hole"><Icon name={icon} size={size > 60 ? 26 : size < 50 ? 18 : 22} color={iconColor} /></span>
        <span class="ring__arm" aria-hidden="true"><span class="ring__dot" /></span>
        {editable && <span class="ring__edit" aria-hidden="true"><Icon name="edit" size={12} color="#0B0C0C" /></span>}
      </span>
      <span class="ring__label">{label}</span>
      {sub && <span class="ring__sub">{sub}</span>}
    </>
  )
  const cls = size === 44 ? 'ring ring--s' : 'ring'
  if (href) return <a class={cls} href={href} aria-label={name}>{body}</a>
  if (onClick) return <button type="button" class={cls} onClick={onClick} aria-pressed={pressed ? 'true' : 'false'} aria-label={name} data-hold={holdId}>{body}</button>
  return <span class={cls}>{body}</span>
}
