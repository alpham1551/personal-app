import { Icon } from './icons'

type Props = {
  checked: boolean
  /** The item's name, for "Tick off Milk" / "Untick Milk". */
  name: string
  onChange: (checked: boolean) => void
}

/**
 * The box at the right end of a row, as everywhere in the app (2.01.2027): only this box ticks an item off,
 * a tap on the rest of the row edits it.
 * 56 px wide, at least 44 px tall. The border follows the row's text colour, so it shows on the red (late)
 * and yellow (soon) rows; ticked = brand blue. A swipe may start on it (it sits where a swipe left begins);
 * SwipeRow swallows the click that ends the swipe, so it never ticks.
 */
export function Checkbox({ checked, name, onChange }: Props) {
  return (
    <button type="button" class={`cb${checked ? ' is-checked' : ''}`} aria-pressed={checked ? 'true' : 'false'}
      aria-label={checked ? `Untick ${name}` : `Tick off ${name}`}
      onClick={() => onChange(!checked)}>
      <span class="cb__box" aria-hidden="true">{checked && <Icon name="check" size={16} />}</span>
    </button>
  )
}
