import { act, render, screen } from '@testing-library/preact'
import { NavBlob } from './NavBlob'

// jsdom has no layout: five made-up buttons, 60 px wide each.
const bar = (index: number) => <nav><NavBlob index={index} />{[0, 1, 2, 3, 4].map((i) => <a key={i} class="bottom-bar__link" />)}</nav>
let frames: FrameRequestCallback[] = []
let now = 0
const frame = () => { now += 16; const f = frames; frames = []; act(() => f.forEach((x) => x(now))) }

beforeEach(() => {
  frames = []; now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
  vi.stubGlobal('cancelAnimationFrame', () => { frames = [] })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60)
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return [...this.parentElement!.querySelectorAll('a')].indexOf(this as HTMLAnchorElement) * 60
  })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
const box = () => { const s = screen.getByTestId('nav-blob').style; return { left: parseFloat(s.left), width: parseFloat(s.width), height: parseFloat(s.height) } }

test('opens as a circle on the current button; a change stretches it over and closes it on the new one', () => {
  const { rerender } = render(bar(1))
  expect(box()).toEqual({ left: 66, width: 48, height: 48 })
  rerender(bar(4))
  for (let i = 0; i < 8; i++) frame()
  expect(box().width).toBeGreaterThan(80)
  expect(box().height).toBeLessThan(48)
  for (let i = 0; i < 200 && frames.length; i++) frame()
  expect(frames).toHaveLength(0) // it stops by itself
  expect(box()).toEqual({ left: 246, width: 48, height: 48 })
})

test('reduced motion: it is simply on the new button', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { rerender } = render(bar(0))
  rerender(bar(2))
  expect(box()).toEqual({ left: 126, width: 48, height: 48 })
})
