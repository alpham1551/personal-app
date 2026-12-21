import { useEffect, useState } from 'preact/hooks'

export function OfflineBanner() {
  const [offline, setOffline] = useState(() => !navigator.onLine)
  useEffect(() => {
    const on = () => setOffline(false)
    const off = () => setOffline(true)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => { removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])
  if (!offline) return null
  return <p class="offline-banner" role="status">Offline · changes will sync</p>
}
