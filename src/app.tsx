import { useEffect, useLayoutEffect } from 'preact/hooks'
import { useRoute } from './router'
import { BottomBar, LABELS } from './ui/BottomBar'
import { Placeholder } from './screens/Placeholder'
import { AuthGate } from './auth/AuthGate'
import { LockGate } from './auth/LockGate'
import { OfflineBanner } from './ui/OfflineBanner'
import { Health } from './screens/health/Health'
import { OutboxSync } from './data/OutboxSync'
import { Today } from './screens/today/Today'
import { Lists } from './screens/lists/Lists'
import { Friends } from './screens/friends/Friends'
import { MyCard } from './screens/people/MyCard'
import { loadSettings } from './data/settings'

/** Loads the owner's settings once signed in, so screens and helpers read them from the device copy. */
function SettingsSync() {
  useEffect(() => { loadSettings().catch(() => { /* screens show the device copy or neutral defaults */ }) }, [])
  return null
}

export function App() {
  const { route, tab, params } = useRoute()
  // 20.12 fix: every new screen opens at the top. Without this the scroll of a long page (Today) carried
  // over, so Health opened half way down, on History. A layout effect runs before the screens' own
  // effects, so deep links (?item=, ?month=) still scroll to their row afterwards.
  const screenKey = `${route}/${tab ?? ''}?${new URLSearchParams(params)}`
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [screenKey])
  return (
    <div data-testid="app-root">
      <AuthGate>
        <LockGate>
          <OutboxSync />
          <SettingsSync />
          {route === 'health' ? <Health key={`${tab ?? ''}?${new URLSearchParams(params)}`} tab={tab} params={params} /> : route === 'today' ? <Today /> : route === 'lists' ? <Lists key={`${tab ?? ''}?${new URLSearchParams(params)}`} tab={tab} params={params} /> : route === 'friends' ? <Friends key={tab ?? ''} id={tab} /> : route === 'people' ? <MyCard key={new URLSearchParams(params).toString()} params={params} /> : <Placeholder title={LABELS[route]} />}
          <BottomBar current={route} />
        </LockGate>
      </AuthGate>
      <OfflineBanner />
    </div>
  )
}
