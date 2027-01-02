import { Icon } from './icons'

/**
 * The one look of every checkbox in the app (2.01.2027, the home screen's): a 28 px ring; ticked = white with a
 * dark check. Styles: .tick__box. Only the look: the button around it belongs to the screen.
 */
export function TickBox({ on = false }: { on?: boolean }) {
  return <span class={`tick__box${on ? ' is-on' : ''}`} aria-hidden="true">{on && <Icon name="check" size={22} color="#0B0C0C" />}</span>
}

type Props = {
  checked: boolean
  /** The item's name, for "Tick off Milk" / "Untick Milk". */
  name: string
  onChange: (checked: boolean) => void
}

/**
 * The box at the right end of a row, as everywhere in the app (2.01.2027): only this box ticks an item off,
 * a tap on the rest of the row edits it.
 * 56 px wide, at least 44 px tall. A swipe may start on it (it sits where a swipe left begins);
 * SwipeRow swallows the click that ends the swipe, so it never ticks.
 */
export function Checkbox({ checked, name, onChange }: Props) {
  return (
    <button type="button" class={`cb${checked ? ' is-checked' : ''}`} aria-pressed={checked ? 'true' : 'false'}
      aria-label={checked ? `Untick ${name}` : `Tick off ${name}`}
      onClick={() => onChange(!checked)}>
      <TickBox on={checked} />
    </button>
  )
}
