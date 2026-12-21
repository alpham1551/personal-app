import { render, screen } from '@testing-library/preact'
import { Ring } from './Ring'

test('ring clamps share and labels percent', () => {
  render(<div><Ring share={1.3} size={58} icon="sun" label="Sun" sub="Done" /><Ring share={-1} size={58} icon="sun" label="Parents" sub="19:00" /></div>)
  const over = screen.getByRole('img', { name: 'Sun: 100%' })
  expect(over.getAttribute('style')).toContain('--p: 100')
  const under = screen.getByRole('img', { name: 'Parents: 0%' })
  expect(under.getAttribute('style')).toContain('--p: 0')
})

test('track, line and dot share the disc: the dot rides an arm turned around the same centre (20.12)', () => {
  render(<Ring share={0.37} size={64} icon="sun" label="Sun" sub="" />)
  const disc = screen.getByRole('img', { name: 'Sun: 37%' })
  expect(disc.getAttribute('style')).toContain('width: 64px; height: 64px; --p: 37')
  for (const part of ['.ring__arc', '.ring__hole', '.ring__arm']) expect(disc.querySelector(`:scope > ${part}`)).not.toBeNull()
  expect(disc.querySelector('.ring__arm > .ring__dot')).not.toBeNull()
  expect(disc.querySelector('[style*="offset-path"]')).toBeNull()
})

test('ring with href is a link', () => {
  render(<Ring share={0.5} size={78} icon="ruler" label="Measurements" sub="4 of 7" href="#/health/measurements" />)
  expect(screen.getByRole('link')).toHaveAttribute('href', '#/health/measurements')
})
