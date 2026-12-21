import { useEffect, useState } from 'preact/hooks'

/**
 * The current time: refreshed every minute and whenever the app comes back to the front, so a new
 * day shows at once after a night in the background. `fixed` pins it (tests).
 */
export function useNow(fixed?: Date): Date {
  const [now, setNow] = useState(() => fixed ?? new Date())
  useEffect(() => {
    if (fixed) { setNow(fixed); return }
    const tick = () => setNow(new Date())
    const onVisible = () => { if (document.visibilityState === 'visible') tick() }
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
  }, [fixed?.getTime()])
  return now
}
