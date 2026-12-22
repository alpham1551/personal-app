import { addFix, emptyTrack, endTrack, metres, type Fix, type Track } from './track'

const M = 111_320, LAT = 45, LON = 21
const fix = (x: number, y: number, t: number, p: Partial<Fix> = {}): Fix => ({ t, lat: LAT + y / M, lon: LON + x / (M * Math.cos(LAT * Math.PI / 180)), acc: 5, speed: null, ...p })
const run = (fs: Fix[], tr: Track = emptyTrack()) => fs.reduce(addFix, tr)

/** Repeatable "random" numbers, so a failing case can be run again. */
function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 } }
/** GPS error drifts slowly around the true place, it does not jump freshly each second. */
function wobble(seed: number, sd: number) {
  const r = rng(seed); let x = 0, y = 0
  const n = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r())
  const keep = 0.95, add = sd * Math.sqrt(1 - keep * keep)
  return () => { x = x * keep + n() * add; y = y * keep + n() * add; return [x, y] }
}

test('metres: 1 degree of latitude is about 111.2 km', () => {
  expect(metres({ lat: 45, lon: 21 }, { lat: 46, lon: 21 }) / 1000).toBeCloseTo(111.2, 1)
})

test('simulated 5 km runs at 3 paces, 3 m of GPS wobble: within 3 %', () => {
  for (const speed of [1.6, 2.5, 3.5]) for (const seed of [1, 2, 3, 4]) {
    const w = wobble(seed, 3), fs: Fix[] = []
    for (let t = 0; t * speed <= 5000; t++) {
      const a = t * speed / 300, [ex, ey] = w()
      fs.push(fix(300 * Math.cos(a) + ex, 300 * Math.sin(a) + ey, t * 1000, { speed }))
    }
    const { m } = run(fs)
    expect(Math.abs(m - 5000) / 5000, `${speed} m/s, seed ${seed}: ${Math.round(m)} m`).toBeLessThan(0.03)
  }
})

test('5 minutes standing at a crossing adds nothing when the phone reports speed, and little when it does not', () => {
  const w = wobble(7, 3), still: Fix[] = Array.from({ length: 300 }, (_, i) => { const [x, y] = w(); return fix(x, y, i * 1000) })
  expect(run(still.map((f) => ({ ...f, speed: 0 }))).m).toBe(0)
  expect(run(still).m).toBeLessThan(150)
})

test('a weak reading, a jump and a repeated reading are ignored', () => {
  const base = run([fix(0, 0, 0), fix(20, 0, 8000)])
  expect(base.m).toBeCloseTo(20, 0)
  expect(addFix(base, fix(60, 0, 16_000, { acc: 80 }))).toBe(base)
  expect(addFix(base, fix(500, 0, 9000)).m).toBe(base.m)
  expect(addFix(base, fix(40, 0, 8000)).m).toBe(base.m)
})

test('a gap is bridged in a straight line and remembered; standing still is not a gap', () => {
  const gap = run([fix(0, 0, 0), fix(300, 0, 120_000)])
  expect(gap.m).toBeCloseTo(300, 0)
  expect(gap.gapM).toBeCloseTo(300, 0)
  const wait = run([...Array.from({ length: 60 }, (_, i) => fix(0, 0, i * 1000)), fix(10, 0, 63_000)])
  expect(wait.m).toBeCloseTo(10, 0)
  expect(wait.gapM).toBe(0)
})

test('the last metres before Pause count when moving, not when standing', () => {
  const tr = run([fix(0, 0, 0), fix(20, 0, 8000)])
  expect(endTrack(tr, fix(26, 0, 10_000, { speed: 3 })).m).toBeCloseTo(26, 0)
  expect(endTrack(tr, fix(26, 0, 10_000, { speed: 0 })).m).toBe(tr.m)
  expect(endTrack(tr, null)).toMatchObject({ m: tr.m, at: null, seen: null })
})
