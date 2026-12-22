import { useEffect } from 'preact/hooks'
import { retryGps, start, warmUp } from '../../run/liveRun'
import { useLive } from './LiveRun'

/** One tap on Run: start a new one, or log one already done. */
export function RunSheet({ onClose, onLogPast }: { onClose: () => void; onLogPast: () => void }) {
  const { run, count, gps } = useLive()
  useEffect(() => warmUp(), [])
  useEffect(() => { if (run) onClose() }, [run])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && count == null) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [count])
  const go = () => { if (gps === 'denied') retryGps(); start() }
  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="run-title">
        <div class="sheet__head">
          <h2 id="run-title" class="sheet__title">Run</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {gps === 'denied' && <p class="alert" role="alert">Location is blocked, so distance can't be measured. Allow Location for this app in the browser's site settings, then tap Start again.</p>}
        {gps === 'none' && <p class="alert" role="alert">This device has no location, so distance can't be measured.</p>}
        {(gps === 'ready' || gps === 'searching') && <p class="run-gps" role="status" data-gps={gps}>{gps === 'ready' ? 'GPS ready' : 'Looking for GPS…'}</p>}
        <p class="run-hint">Keep the app open while you run. It keeps the screen on; if you lock the phone, GPS pauses.</p>
        <button type="button" class="btn-secondary run-past" onClick={onLogPast}>Log a past run</button>
        <button type="button" class="btn-primary run-start" disabled={gps === 'none'} onClick={go}>Start a run</button>
      </div>
    </div>
  )
}
