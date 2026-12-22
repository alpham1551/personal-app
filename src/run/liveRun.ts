import { bucharestDate } from '../health/measure'
import { saveWorkout, type Workout } from '../data/workouts'
import { addFix, emptyTrack, endTrack, isGood, type Fix, type Track } from './track'

/**
 * The run being recorded. It lives outside the screens and every change is written to this device, so
 * it goes on when a screen closes, the app updates itself, or Android closes the app: opening the app
 * again carries on with the same run. Only Stop ends it.
 */
export type LiveRun = {
  id: string
  day: string
  phase: 'running' | 'paused' | 'done'
  startedAt: number
  endedAt: number | null
  /** Running time before the current stretch (ms), and when the current stretch began. */
  ms: number
  since: number | null
  track: Track
}
export type Gps = 'off' | 'searching' | 'ready' | 'denied' | 'none'
export type State = { run: LiveRun | null; count: number | null; gps: Gps; save: 'idle' | 'saving' | 'saved' | 'failed'; error: string }

export const RUN_KEY = 'run:live'
/** Finished runs the server has not confirmed yet. */
export const UNSENT_KEY = 'run:unsent'
export const COUNT_FROM = 3
/** A reading older than this no longer counts as signal. */
const FRESH_MS = 10_000
/** Not even a weak reading for this long while the app is in front: ask the phone again. A cold start can need 30 s, so not sooner. */
const RESTART_MS = 60_000
const MAX_SECONDS = 86_400
const MAX_KM = 300

let state: State = { run: read(), count: null, gps: 'off', save: 'idle', error: '' }
const subs = new Set<() => void>()
let watch: number | null = null
let watchFrom = 0
let lastGood: Fix | null = null
let lastHeard = 0
let ticker: ReturnType<typeof setInterval> | undefined
let countTimer: ReturnType<typeof setTimeout> | undefined
let warmers = 0

function read(): LiveRun | null {
  try {
    const r = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null')
    return r && typeof r.id === 'string' && r.track && typeof r.track.m === 'number' && typeof r.ms === 'number' ? r : null
  } catch { return null }
}
function store(run: LiveRun | null) {
  try { run ? localStorage.setItem(RUN_KEY, JSON.stringify(run)) : localStorage.removeItem(RUN_KEY) } catch { /* storage full: the run goes on in memory */ }
}
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  if ('run' in patch) store(state.run)
  subs.forEach((f) => f())
}

export const getState = () => state
export function subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f) } }
/** True from the countdown until the result is closed: the app must not reload itself. */
export const isRecording = () => state.count != null || state.run != null
export const elapsedMs = (r: LiveRun, now = Date.now()) => r.ms + (r.since == null ? 0 : Math.max(0, now - r.since))

const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p) } catch { /* no vibration here */ } }

// ---- GPS ---------------------------------------------------------------------------------------
function onFix(p: GeolocationPosition) {
  lastHeard = Date.now()
  const f: Fix = { t: Math.min(p.timestamp, Date.now()), lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed }
  if (!isGood(f)) return
  lastGood = f
  const run = state.run
  if (run?.phase === 'running' && run.since != null && f.t >= run.since) {
    const track = addFix(run.track, f)
    if (track !== run.track) { set({ run: { ...run, track }, gps: 'ready' }); return }
  }
  if (state.gps !== 'ready') set({ gps: 'ready' })
}
function onGpsError(e: GeolocationPositionError) {
  if (e.code === 1) {
    stopWatch()
    clearTimeout(countTimer) // no location, no distance: the count stops and the pop-up says what to do
    set({ gps: 'denied', count: null })
  } else if (state.gps !== 'searching') set({ gps: 'searching' })
}
function startWatch() {
  if (watch != null) return
  if (!navigator.geolocation) { set({ gps: 'none' }); return }
  if (state.gps !== 'ready') set({ gps: 'searching' })
  watchFrom = Date.now()
  watch = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 0 })
}
function stopWatch() {
  if (watch != null) navigator.geolocation.clearWatch(watch)
  watch = null
}
const recording = () => state.count != null || state.run?.phase === 'running' || state.run?.phase === 'paused'

function check() {
  if (document.visibilityState !== 'visible' || watch == null) return
  const now = Date.now()
  if (state.gps === 'ready' && (!lastGood || now - lastGood.t > FRESH_MS)) set({ gps: 'searching' })
  if (now - Math.max(watchFrom, lastHeard) > RESTART_MS) { stopWatch(); startWatch() }
}
function sync() {
  if (recording() || warmers > 0) {
    if (state.gps !== 'denied') startWatch()
    ticker ??= setInterval(check, 2000)
  } else {
    stopWatch()
    clearInterval(ticker); ticker = undefined
    lastGood = null
    if (state.gps !== 'off' && state.gps !== 'denied') set({ gps: 'off' })
  }
}
function onReturn() {
  if (document.visibilityState !== 'visible' || !(recording() || warmers > 0)) return
  // The phone may have dropped the old request while the app was hidden; location may also be allowed by now.
  stopWatch()
  set({ gps: 'searching' })
  sync()
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onReturn)
// The app open twice (installed and in a tab): both follow the same run, so an old copy cannot bring a finished one back.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key !== RUN_KEY) return
  state = { ...state, run: read() }
  sync()
  subs.forEach((f) => f())
})

/** Looks for GPS before the start, only when location is already allowed (else the question comes at Start). */
export function warmUp(): () => void {
  let on = false, live = true
  const go = () => { if (live && !on) { on = true; warmers++; sync() } }
  navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') go() }, () => {})
  return () => { live = false; if (on) { on = false; warmers--; sync() } }
}
/** Called by the app when it opens: a run left open carries on. */
export function resumeLive() { sync() }

function unsent(): Workout[] {
  try { const v = JSON.parse(localStorage.getItem(UNSENT_KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
function setUnsent(list: Workout[]) {
  try { list.length ? localStorage.setItem(UNSENT_KEY, JSON.stringify(list)) : localStorage.removeItem(UNSENT_KEY) } catch { /* storage full */ }
}
/** Saves one finished run; it leaves the device's list only once it is saved or in the offline queue. */
async function sendRun(w: Workout) {
  await saveWorkout(w)
  setUnsent(unsent().filter((x) => x.id !== w.id))
}
/** Once signed in: runs that never got through (app closed too soon, server refused) are tried again. */
export function sendUnsent() { for (const w of unsent()) if (w.id !== state.run?.id || state.save === 'idle') sendRun(w).catch(() => { /* stays for the next opening */ }) }
export function retryGps() { set({ gps: 'searching' }); stopWatch(); sync() }

// ---- The run -----------------------------------------------------------------------------------
/** Asks for location first (the phone's own question), then 3, 2, 1. */
export function start() {
  if (state.run || state.count != null) return
  set({ count: COUNT_FROM, save: 'idle', error: '', gps: state.gps === 'denied' ? 'searching' : state.gps })
  sync()
  buzz(60)
  const next = (n: number) => {
    countTimer = setTimeout(() => {
      // While the phone asks for location, the count waits.
      if (asking) { next(n); return }
      if (n > 1) { buzz(60); set({ count: n - 1 }); next(n - 1) } else begin()
    }, 1000)
  }
  let asking = false
  navigator.permissions?.query({ name: 'geolocation' }).then((p) => {
    asking = p.state === 'prompt'
    p.onchange = () => { asking = p.state === 'prompt' }
  }, () => {})
  next(COUNT_FROM)
}
export function cancelStart() { clearTimeout(countTimer); set({ count: null }); sync() }

function begin() {
  const now = Date.now()
  buzz(300)
  // The place we stand at now is the start line, when the signal is fresh.
  const at = lastGood && now - lastGood.t < 3000 ? { ...lastGood, t: now } : null
  set({
    count: null,
    run: { id: crypto.randomUUID(), day: bucharestDate(new Date(now)), phase: 'running', startedAt: now, endedAt: null, ms: 0, since: now, track: { ...emptyTrack(), at, seen: at ? now : null } },
  })
  sync()
}
export function pause() {
  const r = state.run
  if (r?.phase !== 'running') return
  buzz([80, 80, 80])
  set({ run: { ...r, phase: 'paused', ms: elapsedMs(r), since: null, track: endTrack(r.track, lastGood) } })
}
export function resume() {
  const r = state.run
  if (r?.phase !== 'paused') return
  buzz(300)
  set({ run: { ...r, phase: 'running', since: Date.now() } })
}
export function stop() {
  const r = state.run
  if (!r || r.phase === 'done') return
  buzz([200, 100, 200])
  set({ run: { ...r, phase: 'done', ms: elapsedMs(r), since: null, endedAt: Date.now(), track: endTrack(r.track, lastGood) } })
  setUnsent([...unsent().filter((x) => x.id !== r.id), toWorkout(state.run!)])
  sync()
  void save()
}

export function toWorkout(r: LiveRun): Workout {
  const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.floor(r.ms / 1000)))
  // Rounded down, exactly as the run screen shows them.
  return {
    id: r.id, day: r.day, kind: 'run', routine_id: null, name: 'Run',
    started_at: new Date(r.startedAt).toISOString(), ended_at: r.endedAt == null ? null : new Date(r.endedAt).toISOString(),
    body_kg: null, notes: '', minutes: Math.max(1, Math.round(seconds / 60)), seconds,
    km: Math.min(MAX_KM, Math.floor(r.track.m / 10) / 100), exercises: [], finished: true,
  }
}
export async function save() {
  const r = state.run
  if (r?.phase !== 'done' || state.save === 'saving') return
  set({ save: 'saving', error: '' })
  try {
    await sendRun(toWorkout(r))
    set({ save: 'saved' })
  } catch (e) {
    set({ save: 'failed', error: e instanceof Error ? e.message : String(e) })
  }
}
/** Leaves the result screen. The run is saved, or kept on this device and sent later. */
export function close() { if (state.run?.phase === 'done') set({ run: null, save: 'idle', error: '' }) }

/** Tests only. */
export function resetLive() {
  clearTimeout(countTimer); clearInterval(ticker); ticker = undefined
  if (watch != null) navigator.geolocation?.clearWatch(watch)
  watch = null; lastGood = null; lastHeard = 0; warmers = 0
  state = { run: read(), count: null, gps: 'off', save: 'idle', error: '' }
}
