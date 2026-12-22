import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { cancelStart, close, elapsedMs, getState, pause, resume, resumeLive, save, stop, subscribe, type State } from '../../run/liveRun'
import { clock } from '../../health/workouts'
import { useScreenOn } from '../people/useScreenOn'
import './run.css'

/** No touch for this long while running: the screen goes dark and the buttons lock, for the pocket and the battery. */
export const DIM_MS = 10_000
/** After an unlock it locks again sooner. */
const RELOCK_MS = 5_000
export const HOLD_MS = 900

export function useLive(): State {
  const [s, setS] = useState(getState)
  useEffect(() => { setS(getState()); return subscribe(() => setS(getState())) }, [])
  return s
}

function KeepScreenOn() { useScreenOn(); return null }

/** Handlers for "press and hold": a short touch does nothing. Works with Enter or Space too. */
function useHold(ms: number, done: () => void) {
  const [on, setOn] = useState(false)
  const t = useRef<ReturnType<typeof setTimeout>>(undefined)
  const end = () => { clearTimeout(t.current); setOn(false) }
  const begin = () => { clearTimeout(t.current); setOn(true); t.current = setTimeout(() => { setOn(false); done() }, ms) }
  useEffect(() => () => clearTimeout(t.current), [])
  const isKey = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' '
  return [on, {
    onPointerDown: begin, onPointerUp: end, onPointerLeave: end, onPointerCancel: end, onBlur: end,
    onContextMenu: (e: Event) => e.preventDefault(),
    onKeyDown: (e: KeyboardEvent) => { if (isKey(e)) { e.preventDefault(); if (!e.repeat) begin() } },
    onKeyUp: (e: KeyboardEvent) => { if (isKey(e)) end() },
  }] as const
}

const km = (m: number) => (Math.floor(m / 10) / 100).toFixed(2)

function Numbers({ m, ms }: { m: number; ms: number }) {
  return (
    <div class="run__nums">
      <p class="run__km"><span data-testid="run-km">{km(m)}</span><small>km</small></p>
      <p class="run__time"><span data-testid="run-time">{clock(ms / 1000)}</span><small>time</small></p>
    </div>
  )
}

function StopButton() {
  const [on, hold] = useHold(HOLD_MS, stop)
  return <button type="button" class={`run__btn run__btn--stop${on ? ' is-held' : ''}`} style={{ '--hold': `${HOLD_MS}ms` }} {...hold}><span>Hold to stop</span></button>
}

function Dark({ onWake, signal, children }: { onWake: () => void; signal: string; children: ComponentChildren }) {
  const [on, hold] = useHold(HOLD_MS, onWake)
  return (
    <section class={`run run--dark${on ? ' is-held' : ''}`} aria-label="Running, buttons locked">
      <p class="run__state" role="status">{signal}</p>
      {children}
      {/* Only this spot unlocks, so a leg against the screen rarely does. A screen reader's tap (detail 0) counts as a hold. */}
      <button type="button" class="run__unlock" {...hold} onClick={(e) => { if (e.detail === 0) onWake() }}>Hold to unlock</button>
    </section>
  )
}

/** The run screen: distance and time, nothing else. Covers the app from the countdown until Done. */
export function LiveRun() {
  const s = useLive()
  const { run, count, gps } = s
  const [, tick] = useState(0)
  const [dark, setDark] = useState(false)
  const [touched, setTouched] = useState(0)
  const running = run?.phase === 'running'
  const active = run != null || count != null

  useEffect(() => { resumeLive() }, [])
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => tick((n) => n + 1), 250)
    return () => clearInterval(t)
  }, [running])
  useEffect(() => {
    setDark(false)
    if (!running) return
    const t = setTimeout(() => setDark(true), touched ? RELOCK_MS : DIM_MS)
    return () => clearTimeout(t)
  }, [running, touched])
  // The phone's Back button must not leave a run.
  useEffect(() => {
    if (!active) return
    const guard = () => {
      if (getState().count != null) { cancelStart(); return } // Back during 3-2-1 = Cancel
      history.pushState({ run: true }, '')
    }
    if (!history.state?.run) history.pushState({ run: true }, '') // still there after a reload
    addEventListener('popstate', guard)
    return () => { removeEventListener('popstate', guard); if (history.state?.run) history.back() }
  }, [active])

  if (count != null) {
    return (
      <section class="run run--count" aria-label="Starting">
        <KeepScreenOn />
        <p key={count} class="run__count" role="status">{count}</p>
        <button type="button" class="run__cancel" onClick={cancelStart}>Cancel</button>
      </section>
    )
  }
  if (!run) return null

  const nums = <Numbers m={run.track.m} ms={elapsedMs(run)} />
  if (run.phase === 'done') {
    return (
      <section class="run" aria-label="Run finished">
        <p class="run__state" role="status">{s.save === 'failed' ? 'Not sent yet' : s.save === 'saving' ? 'Saving…' : 'Run saved'}</p>
        {nums}
        <div class="run__foot">
          {s.error && <p class="alert" role="alert">Kept on this device. It is sent again each time the app opens. ({s.error})</p>}
          {run.track.gapM >= 50 && <p class="run-hint">{km(run.track.gapM)} km of this is a straight line, drawn while GPS was off. The real distance may be longer.</p>}
          {s.save === 'failed' && <button type="button" class="btn-secondary run-past" onClick={() => { void save() }}>Try again</button>}
          <button type="button" class="btn-primary run-start" onClick={close}>Done</button>
        </div>
      </section>
    )
  }

  const signal = gps === 'denied' || gps === 'none' ? 'Location is blocked: only time is counted' : gps === 'ready' ? '' : 'Looking for GPS…'
  if (dark && running) return <><KeepScreenOn /><Dark signal={signal} onWake={() => setTouched((n) => n + 1)}>{nums}</Dark></>
  return (
    <section class={`run${running ? '' : ' run--paused'}`} aria-label={running ? 'Running' : 'Run paused'} onPointerDown={() => setTouched((n) => n + 1)}>
      <KeepScreenOn />
      <p class="run__state" role="status">{running ? signal : 'Paused'}</p>
      {nums}
      <div class="run__acts">
        {running
          ? <button type="button" class="run__btn run__btn--pause" onClick={pause}>Pause</button>
          : <><StopButton /><button type="button" class="run__btn run__btn--go" onClick={resume}>Resume</button></>}
      </div>
    </section>
  )
}
