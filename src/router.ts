import { useEffect, useState } from 'preact/hooks'

export type Route = 'today' | 'health' | 'lists' | 'friends' | 'people'

// 20.12 (later): Home & rent removed; Friends takes its slot. 'people' stays the My card route (the app-icon shortcut opens it).
export const ROUTES: readonly Route[] = ['today', 'health', 'lists', 'friends', 'people']

export type Location = { route: Route; tab?: string; params: Record<string, string> }

/** "#/health/measurements?month=2025-12" → { route: 'health', tab: 'measurements', params: { month: '2025-12' } }. */
export function parseRoute(hash: string): Location {
  const raw = hash.replace(/^#\/?/, '')
  const q = raw.indexOf('?')
  const path = q < 0 ? raw : raw.slice(0, q)
  const params: Record<string, string> = {}
  if (q >= 0) new URLSearchParams(raw.slice(q + 1)).forEach((v, k) => { params[k] = v })
  const [name, tab] = path.split('/')
  if (!(ROUTES as readonly string[]).includes(name)) return { route: 'today', tab: undefined, params: {} }
  return { route: name as Route, tab: tab || undefined, params }
}

export function useRoute(): Location {
  const [loc, setLoc] = useState<Location>(() => parseRoute(location.hash))
  useEffect(() => {
    const onChange = () => setLoc(parseRoute(location.hash))
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  return loc
}
