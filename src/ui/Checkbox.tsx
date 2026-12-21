import { Icon } from './icons'

type Props = {
  checked: boolean
  /** The item's name, for "Tick off Milk" / "Untick Milk". */
  name: string
  onChange: (checked: boolean) => void
}

/**
 * The box on the left of every list row (20.12): only this box ticks an item off, a tap on the row edits it.
 * 56 px wide, at least 44 px tall. The border follows the row's text colour, so it shows on the red (late)
 * and yellow (soon) rows; ticked = brand blue. A press here never starts a SwipeRow drag.
 */
export function Checkbox({ checked, name, onChange }: Props) {
  return (
    <button type="button" class={`cb${checked ? ' is-checked' : ''}`} aria-pressed={checked ? 'true' : 'false'}
      aria-label={checked ? `Untick ${name}` : `Tick off ${name}`}
      onPointerDown={(e) => e.stopPropagation()} onClick={() => onChange(!checked)}>
      <span class="cb__box" aria-hidden="true">{checked && <Icon name="check" size={16} />}</span>
    </button>
  )
}
