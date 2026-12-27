import { ROUTES, type Route } from '../router'
import { tokens } from '../theme/tokens'
import { Icon, type IconName } from './icons'
import { NavBlob } from './NavBlob'

export const LABELS: Record<Route, string> = {
  today: 'Today',
  health: 'Health',
  lists: 'Lists',
  friends: 'Friends',
  people: 'My card',
}

/** 20.12: Friends uses the two-people icon; My card an ID card. */
const ICONS: Record<Route, IconName> = { today: 'today', health: 'health', lists: 'lists', friends: 'people', people: 'card' }

export function BottomBar({ current }: { current: Route }) {
  return (
    <nav aria-label="Sections" class="bottom-bar">
      <NavBlob index={ROUTES.indexOf(current)} />
      {ROUTES.map(r => {
        const on = r === current
        return (
          <a key={r} href={`#/${r}`} aria-label={LABELS[r]} aria-current={on ? 'page' : undefined}
            class={on ? 'bottom-bar__link is-current' : 'bottom-bar__link'}>
            <Icon name={ICONS[r]} color={tokens.white} />
          </a>
        )
      })}
    </nav>
  )
}
