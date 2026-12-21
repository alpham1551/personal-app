import { useEffect } from 'preact/hooks'

type Sentinel = { release: () => Promise<void> }
type WakeLock = { request: (type: 'screen') => Promise<Sentinel> }

/**
 * Keeps the screen from dimming while the card is open. The browser drops the
 * lock whenever the app goes to the background, so it is asked for again on every return. Where the
 * phone or browser refuses (battery saver, no support), the screen simply dims as usual.
 */
export function useScreenOn(): void {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock
    if (!wl) return
    let lock: Sentinel | null = null
    let live = true
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const got = await wl.request('screen')
        if (live) lock = got
        else void got.release()
      } catch { /* refused: the screen dims as usual */ }
    }
    const onVisible = () => { void ask() }
    void ask()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release().catch(() => {})
    }
  }, [])
}
