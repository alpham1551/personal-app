import { ALL, CLOSENESS, type Closeness } from '../../friends/friends'

const NAME: Record<Closeness, string> = { Acquaintance: 'Acquaintances', Friend: 'Friends', 'Close friend': 'Close' }
const TONE: Record<Closeness, string> = { Acquaintance: 'acq', Friend: 'friend', 'Close friend': 'close' }
/** Outer edge of each band, outside in, in a 76-wide drawing; the middle (radius 14) holds the number. */
const RADIUS: Record<Closeness, number> = { Acquaintance: 37, Friend: 29.5, 'Close friend': 22 }

type Props = { counts: Record<Closeness, number>; value: string; onChange: (v: string) => void }

/**
 * Friendship status filter (22.12, option C): a small target beside three name buttons. One status at a time;
 * a second tap, or a tap on the middle, shows everyone. With none chosen all three are in full colour, else the
 * other two go grey. The rings repeat the buttons for touch, so screen readers get the buttons only.
 */
export function StatusFilter({ counts, value, onChange }: Props) {
  const total = CLOSENESS.reduce((n, c) => n + counts[c], 0)
  const pick = (c: Closeness) => onChange(value === c ? ALL : c)
  const look = (c: Closeness) => (value === ALL || value === c ? `is-${TONE[c]}` : 'is-off')
  return (
    <div class="fr-status" role="group" aria-label="Status">
      <svg class="fr-status__ring" viewBox="0 0 76 76" aria-hidden="true">
        <defs><linearGradient id="fr-orange"><stop offset="0" stop-color="#FFA24A" /><stop offset="1" stop-color="#F4691E" /></linearGradient></defs>
        {CLOSENESS.map((c) => <circle key={c} data-status={c} class={look(c)} cx="38" cy="38" r={RADIUS[c]} onClick={() => pick(c)} />)}
        <g data-status="all" onClick={() => onChange(ALL)}>
          <circle class="fr-status__hole" cx="38" cy="38" r="14" />
          <text x="38" y="43" text-anchor="middle">{value === ALL ? total : counts[value as Closeness]}</text>
        </g>
      </svg>
      {CLOSENESS.map((c) => (
        <button key={c} type="button" class={`fr-status__btn ${look(c)}`} aria-pressed={value === c ? 'true' : 'false'}
          aria-label={`${NAME[c]} ${counts[c]}`} onClick={() => pick(c)}>
          <b>{counts[c]}</b>
          <span>{NAME[c]}</span>
        </button>
      ))}
    </div>
  )
}
