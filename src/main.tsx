import { render } from 'preact'
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import '@fontsource/geist/700.css'
import './theme/global.css'
import { App } from './app.tsx'
// Brand 2B: shape, depth and motion. Imported after App so it comes after every screen's CSS.
import './theme/brand.css'
import { installCacheGuard } from './data/measurements'
import { registerSW } from 'virtual:pwa-register'
import { isRecording, subscribe } from './run/liveRun'

installCacheGuard()

// 20.12: new versions reach the phone without a manual reload. A home-screen web app is often only
// resumed, never reloaded, so it kept old code for hours. Check for a new build on every return to the
// front (and hourly); autoUpdate then activates it and the page reloads once by itself.
registerSW({
  immediate: true,
  // Never in the middle of a run: the reload waits until it is stopped and its result closed.
  onNeedReload() {
    const go = () => { if (!isRecording()) location.reload() }
    subscribe(go)
    go()
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => { if (navigator.onLine) void reg.update().catch(() => {}) }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
    setInterval(check, 60 * 60 * 1000)
  },
})

render(<App />, document.getElementById('app')!)
