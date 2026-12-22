// Distance from phone GPS fixes. Pure: no browser, no clock, so it is tested with simulated runs.

/** One GPS reading: time (ms), place, how far off it may be (m), and the phone's own speed (m/s) when it gives one. */
export type Fix = { t: number; lat: number; lon: number; acc: number; speed: number | null }
export type Track = {
  /** Metres counted so far. */
  m: number
  /** The last place counted; the next metres are measured from here. Null = the next good reading starts afresh. */
  at: Fix | null
  /** Time of the last good reading, counted or not: tells a gap from standing still. */
  seen: number | null
  /** Of `m`, the metres bridged in a straight line because the phone gave no reading for GAP_MS or longer. */
  gapM: number
}

/** Readings that may be further off than this are ignored. */
export const MAX_ACC_M = 30
/** A step is counted once it is at least this long: shorter ones are mostly GPS wobble. */
export const MIN_STEP_M = 8
/** Faster than this (29 km/h) is a GPS jump, not a run. */
export const MAX_SPEED = 8
/** No reading for this long = a gap (screen off, another app in front, a tunnel). */
export const GAP_MS = 20_000
/** Below this the phone itself says we stand still. */
const STILL_SPEED = 0.4

export const emptyTrack = (): Track => ({ m: 0, at: null, seen: null, gapM: 0 })

const RAD = Math.PI / 180
export function metres(a: Pick<Fix, 'lat' | 'lon'>, b: Pick<Fix, 'lat' | 'lon'>): number {
  const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export const isGood = (f: Fix) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && f.acc > 0 && f.acc <= MAX_ACC_M

/** Adds one reading. Returns the same object when the reading is not usable. */
export function addFix(tr: Track, f: Fix): Track {
  if (!isGood(f)) return tr
  if (!tr.at || tr.seen == null) return { ...tr, at: f, seen: f.t }
  if (f.t <= tr.seen) return tr
  const gap = f.t - tr.seen >= GAP_MS
  const next = { ...tr, seen: f.t }
  const d = metres(tr.at, f)
  // Weak signal wobbles more, so it has to move further before it counts.
  if (d < Math.max(MIN_STEP_M, f.acc * 0.6)) return next
  if (d / ((f.t - tr.at.t) / 1000) > MAX_SPEED) return next
  if (!gap && f.speed != null && f.speed < STILL_SPEED) return next
  return { m: tr.m + d, at: f, seen: f.t, gapM: tr.gapM + (gap ? d : 0) }
}

/** At Pause or Stop: counts the last metres too, which were still too few for a step of their own. */
export function endTrack(tr: Track, last: Fix | null): Track {
  const closed = { ...tr, at: null, seen: null }
  if (!tr.at || !last || tr.seen == null || last.t < tr.seen || !isGood(last)) return closed
  const d = metres(tr.at, last)
  if (d < 3 || d > MAX_ACC_M || last.speed == null || last.speed < STILL_SPEED) return closed
  return { ...closed, m: tr.m + d }
}
