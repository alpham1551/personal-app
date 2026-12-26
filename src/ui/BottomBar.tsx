import { useEffect, useState } from 'preact/hooks'
import { loadGroceries } from '../data/groceries'
import { listTodos } from '../data/todos'
import { bucharestDate } from '../health/measure'
import { LISTS_CHANGED } from '../lists/events'
import { listsBadge } from '../lists/summary'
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

/** D8: grocery items to buy + open tasks due within 7 days. Loaded on mount and 400 ms after the last lists save. */
function useListsBadge(): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    let seq = 0
    const load = () => {
      const mine = ++seq
      Promise.all([loadGroceries(), listTodos()]).then(
        ([g, todos]) => { if (live && mine === seq) setN(listsBadge(g.items, todos, bucharestDate(new Date()))) },
        () => { /* keep the last count; the Lists screen shows the error */ },
      )
    }
    // Every +/- tap fires LISTS_CHANGED: reload once, 400 ms after the last one.
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => { clearTimeout(timer); timer = setTimeout(load, 400) }
    load()
    window.addEventListener(LISTS_CHANGED, later)
    return () => { live = false; clearTimeout(timer); window.removeEventListener(LISTS_CHANGED, later) }
  }, [])
  return n
}

export function BottomBar({ current }: { current: Route }) {
  const badge = useListsBadge()
  return (
    <nav aria-label="Sections" class="bottom-bar">
      <NavBlob index={ROUTES.indexOf(current)} />
      {ROUTES.map(r => {
        const on = r === current
        const count = r === 'lists' ? badge : 0
        return (
          <a key={r} href={`#/${r}`} aria-label={count > 0 ? `${LABELS[r]}, ${count} open` : LABELS[r]} aria-current={on ? 'page' : undefined}
            class={on ? 'bottom-bar__link is-current' : 'bottom-bar__link'}>
            <Icon name={ICONS[r]} color={tokens.white} />
            {count > 0 && <span class="bottom-bar__badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
          </a>
        )
      })}
    </nav>
  )
}
