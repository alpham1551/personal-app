import { Icon, type IconName } from './icons'

/** A grid of icons to pick one from. Styles: energy.css. */
export function IconPicker({ icons, value, onChange }: { icons: IconName[]; value: IconName; onChange: (n: IconName) => void }) {
  return (
    <div class="energy-icons" role="radiogroup" aria-label="Icon">
      {icons.map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n ? 'true' : 'false'} aria-label={n}
          class={`energy-icons__opt${value === n ? ' is-on' : ''}`} onClick={() => onChange(n)}>
          <Icon name={n} size={22} color={value === n ? '#0B0C0C' : '#FFFFFF'} />
        </button>
      ))}
    </div>
  )
}
