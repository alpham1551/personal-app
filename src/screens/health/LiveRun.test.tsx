import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'

const m = vi.hoisted(() => ({ saveWorkout: vi.fn() }))
vi.mock('../../data/workouts', () => m)
import { getState, resetLive, resume, RUN_KEY, sendUnsent, start, UNSENT_KEY } from '../../run/liveRun'
import { LiveRun } from './LiveRun'
import { RunSheet } from './RunSheet'

let ok: ((p: any) => void) | null, bad: ((e: any) => void) | null
const step = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** Runs east at `speed` m/s for `s` seconds, one reading a second. */
let east = 0
async function go(s: number, speed = 3) {
  for (let i = 0; i < s; i++) {
    await step(1000)
    east += speed
    act(() => ok?.({ timestamp: Date.now(), coords: { latitude: 45, longitude: 21 + east / (111_195 * Math.cos(Math.PI / 4)), accuracy: 5, speed } }))
  }
}
const kmShown = () => Number(screen.getByTestId('run-km').textContent)
const time = () => screen.getByTestId('run-time').textContent
async function hold(el: HTMLElement, ms: number) { fireEvent.pointerDown(el); await step(ms); fireEvent.pointerUp(el) }

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2000-01-05T10:00:00Z') })
  localStorage.clear(); east = 0; ok = bad = null
  m.saveWorkout.mockReset().mockResolvedValue('saved')
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition: (a: any, b: any) => { ok = a; bad = b; return 1 }, clearWatch: () => { ok = null },
  } })
  resetLive()
})
// Unmounting steps Back, and jsdom delivers that late, into the next test: drop the guard entry first.
afterEach(() => { history.replaceState(null, ''); cleanup(); localStorage.clear(); resetLive(); vi.useRealTimers() })

async function started() {
  render(<LiveRun />)
  await step(0)
  act(() => start())
  await step(3000)
}

test('3, 2, 1, then distance and time and one button', async () => {
  render(<LiveRun />)
  await step(0)
  act(() => start())
  for (const n of ['3', '2', '1']) { expect(screen.getByRole('status')).toHaveTextContent(n); await step(1000) }
  expect(time()).toBe('0:00')
  await go(100)
  expect(time()).toBe('1:40')
  expect(kmShown()).toBeGreaterThan(0.27)
  expect(kmShown()).toBeLessThanOrEqual(0.3)
})

test('Cancel during the count starts nothing', async () => {
  render(<LiveRun />)
  await step(0)
  act(() => start())
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await step(5000)
  expect(getState().run).toBeNull()
})

test('pause stops both numbers, moving while paused is not counted, resume goes on', async () => {
  await started()
  await go(5)
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  const k = kmShown(), t = time()
  await go(60)
  expect([kmShown(), time()]).toEqual([k, t])
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
  await go(5)
  expect(time()).toBe('0:10')
  expect(kmShown()).toBeLessThan(k + 0.03)
})

test('only a held Stop ends the run; it is saved with exact seconds and km', async () => {
  await started()
  await go(8)
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  await hold(screen.getByRole('button', { name: 'Hold to stop' }), 300)
  await step(2000)
  expect(getState().run?.phase).toBe('paused')
  expect(m.saveWorkout).not.toHaveBeenCalled()
  act(() => resume())
  await go(492)
  await hold(screen.getByRole('button', { name: 'Hold to unlock' }), 1000)
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  await hold(screen.getByRole('button', { name: 'Hold to stop' }), 1000)
  expect(m.saveWorkout).toHaveBeenCalledTimes(1)
  const w = m.saveWorkout.mock.calls[0][0]
  expect(w).toMatchObject({ kind: 'run', day: '2000-01-05', minutes: 8, seconds: 501, finished: true })
  expect(w.km).toBeGreaterThan(1.44)
  expect(w.km).toBeLessThanOrEqual(1.5)
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(localStorage.getItem(RUN_KEY)).toBeNull()
})

test('the app closed in the middle: opening it again carries on with the same run', async () => {
  await started()
  await go(30)
  const id = getState().run!.id
  cleanup()
  resetLive() // what a fresh start of the app reads
  await step(60_000)
  render(<LiveRun />)
  await step(0)
  expect(getState().run!.id).toBe(id)
  expect(time()).toBe('1:30')
  await go(10)
  expect(time()).toBe('1:40')
  expect(kmShown()).toBeGreaterThan(0.09)
})

async function stopIt() {
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  await hold(screen.getByRole('button', { name: 'Hold to stop' }), 1000)
}

test('no signal at the end: Done works at once; closed before it got through, the run is sent on the next opening', async () => {
  m.saveWorkout.mockReturnValue(new Promise(() => {}))
  await started()
  await go(5)
  await stopIt()
  const id = m.saveWorkout.mock.calls[0][0].id
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(getState().run).toBeNull()
  cleanup(); resetLive()
  m.saveWorkout.mockReset().mockResolvedValue('saved')
  sendUnsent()
  await step(0)
  expect(m.saveWorkout.mock.calls.map((c) => c[0].id)).toEqual([id])
  expect(localStorage.getItem(UNSENT_KEY)).toBeNull()
})

test('a saved run is never sent twice, so a later correction elsewhere is safe', async () => {
  await started()
  await go(5)
  await stopIt()
  cleanup(); resetLive() // closed without tapping Done
  render(<LiveRun />)
  sendUnsent()
  await step(0)
  expect(m.saveWorkout).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Run saved')).toBeInTheDocument()
})

test('a save the server refuses never locks the app: try again, or Done and it is kept', async () => {
  m.saveWorkout.mockRejectedValue(new Error('refused'))
  await started()
  await go(5)
  await stopIt()
  expect(screen.getByRole('alert')).toHaveTextContent('refused')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await step(0)
  expect(m.saveWorkout).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(getState().run).toBeNull()
  expect(JSON.parse(localStorage.getItem(UNSENT_KEY)!)).toHaveLength(1)
})

test('weak readings do not make the app ask for GPS again and again', async () => {
  const ask = vi.spyOn(navigator.geolocation, 'watchPosition')
  await started()
  const before = ask.mock.calls.length
  for (let i = 0; i < 100; i++) { await step(1000); act(() => ok?.({ timestamp: Date.now(), coords: { latitude: 45, longitude: 21, accuracy: 60, speed: null } })) }
  expect(ask.mock.calls.length).toBe(before)
  expect(screen.getByRole('status')).toHaveTextContent('Looking for GPS')
})

test('Back during the count cancels it; Back during a run changes nothing', async () => {
  render(<LiveRun />)
  await step(0)
  act(() => start())
  await step(500)
  act(() => { dispatchEvent(new PopStateEvent('popstate')) })
  await step(5000)
  expect(getState().run).toBeNull()
  act(() => start())
  await step(3500)
  act(() => { dispatchEvent(new PopStateEvent('popstate')) })
  expect(getState().run?.phase).toBe('running')
})

test('after 10 s without a touch the buttons lock; a short touch does not unlock', async () => {
  await started()
  await go(11)
  expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
  const dark = screen.getByRole('button', { name: 'Hold to unlock' })
  await hold(dark, 100)
  expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
  await hold(dark, 1000)
  expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
})

test('location blocked: the count stops and the pop-up says so', async () => {
  render(<><RunSheet onClose={() => {}} onLogPast={() => {}} /><LiveRun /></>)
  await step(0)
  fireEvent.click(screen.getByRole('button', { name: 'Start a run' }))
  act(() => bad?.({ code: 1 }))
  await step(4000)
  expect(getState().run).toBeNull()
  expect(screen.getByRole('alert')).toHaveTextContent('Location is blocked')
})
