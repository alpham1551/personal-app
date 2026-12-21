import { vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { useSaved } from './useSaved'

type P = { k?: string; peek: () => string | null; load: () => Promise<string>; events?: string[] }
function Probe({ k = 'a', peek, load, events }: P) {
  const s = useSaved(peek, load, k, events)
  return (
    <div>
      {s.error && <p role="alert">{s.error}</p>}
      {s.data == null ? <p>Loading…</p> : <p data-testid="data">{s.data}</p>}
      <button type="button" onClick={() => s.set((cur) => `${cur} + mine`)}>edit</button>
    </div>
  )
}
const never = () => new Promise<string>(() => {})
const shown = () => screen.getByTestId('data').textContent
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)))
function setVisibility(v: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => setVisibility('visible'))

test('paints the saved copy before the server answers', () => {
  render(<Probe peek={() => 'saved'} load={never} />)
  expect(shown()).toBe('saved')
  expect(screen.queryByText('Loading…')).toBeNull()
})

test('first open says Loading…', () => {
  render(<Probe peek={() => null} load={never} />)
  expect(screen.getByText('Loading…')).toBeTruthy()
})

test('the server answer replaces the saved copy', async () => {
  render(<Probe peek={() => 'saved'} load={async () => 'fresh'} />)
  await waitFor(() => expect(shown()).toBe('fresh'))
})

test('a server error keeps the data and shows the alert', async () => {
  render(<Probe peek={() => 'saved'} load={() => Promise.reject(new Error('boom'))} />)
  expect((await screen.findByRole('alert')).textContent).toBe('boom')
  expect(shown()).toBe('saved')
})

test('a good answer after an error clears the alert', async () => {
  const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('boom')).mockResolvedValue('fresh')
  render(<Probe peek={() => 'saved'} load={load} events={['x:changed']} />)
  await screen.findByRole('alert')
  window.dispatchEvent(new Event('x:changed'))
  await waitFor(() => expect(shown()).toBe('fresh'))
  expect(screen.queryByRole('alert')).toBeNull()
})

test('refreshes when the app returns to the front', async () => {
  const load = vi.fn(async () => 'fresh')
  render(<Probe peek={() => null} load={load} />)
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  setVisibility('hidden')
  await settle()
  expect(load).toHaveBeenCalledTimes(1)
  setVisibility('visible')
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
})

test('refreshes when one of its events fires', async () => {
  const load = vi.fn(async () => 'fresh')
  render(<Probe peek={() => null} load={load} events={['x:changed']} />)
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  window.dispatchEvent(new Event('x:changed'))
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
})

test('events that arrive while a refresh is running get one more refresh, not one each', async () => {
  let release!: (v: string) => void
  const load = vi.fn<() => Promise<string>>()
    .mockImplementationOnce(() => new Promise((r) => { release = r }))
    .mockResolvedValue('second')
  render(<Probe peek={() => null} load={load} events={['x:changed']} />)
  for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('x:changed'))
  expect(load).toHaveBeenCalledTimes(1)
  await act(async () => { release('first') })
  await waitFor(() => expect(shown()).toBe('second'))
  expect(load).toHaveBeenCalledTimes(2)
})

test('a new key starts from its own saved copy and ignores the old key\'s answer', async () => {
  let releaseA!: (v: string) => void
  const loadA = () => new Promise<string>((r) => { releaseA = r })
  const { rerender } = render(<Probe k="a" peek={() => 'saved a'} load={loadA} />)
  rerender(<Probe k="b" peek={() => 'saved b'} load={never} />)
  expect(shown()).toBe('saved b')
  await act(async () => { releaseA('fresh a') })
  await settle()
  expect(shown()).toBe('saved b')
})

test('set changes what is shown at once', async () => {
  render(<Probe peek={() => 'saved'} load={never} />)
  fireEvent.click(screen.getByText('edit'))
  await waitFor(() => expect(shown()).toBe('saved + mine'))
})

test('stops listening when it leaves the screen', async () => {
  const load = vi.fn(async () => 'fresh')
  const { unmount } = render(<Probe peek={() => null} load={load} events={['x:changed']} />)
  await waitFor(() => expect(shown()).toBe('fresh'))
  const counts = [load.mock.calls.length]
  unmount()
  await new Promise((r) => setTimeout(r, 60)) // Preact runs effect cleanups after the next frame
  window.dispatchEvent(new Event('x:changed'))
  counts.push(load.mock.calls.length)
  setVisibility('visible')
  counts.push(load.mock.calls.length)
  await new Promise((r) => setTimeout(r, 0))
  counts.push(load.mock.calls.length)
  expect(counts).toEqual([1, 1, 1, 1])
})

test('a change event shows the device copy at once, before the server answers', () => {
  let onDevice = 'one'
  render(<Probe peek={() => onDevice} load={never} events={['thing:changed']} />)
  onDevice = 'two'
  act(() => { window.dispatchEvent(new Event('thing:changed')) })
  expect(shown()).toBe('two')
})

test('a change event with nothing on the device keeps what is shown', async () => {
  render(<Probe peek={() => null} load={async () => 'server'} events={['thing:changed']} />)
  await waitFor(() => expect(shown()).toBe('server'))
  act(() => { window.dispatchEvent(new Event('thing:changed')) })
  expect(shown()).toBe('server')
})
