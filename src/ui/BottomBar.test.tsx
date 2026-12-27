import { render, screen } from '@testing-library/preact'
import { BottomBar } from './BottomBar'

test('bottom bar has 5 links in order', () => {
  render(<BottomBar current="today" />)
  const links = screen.getAllByRole('link')
  expect(links.map(l => l.getAttribute('aria-label'))).toEqual(['Today', 'Health', 'Lists', 'Friends', 'My card'])
  expect(links.map(l => l.getAttribute('href'))).toEqual(['#/today', '#/health', '#/lists', '#/friends', '#/people'])
})

test('current link marked', () => {
  render(<BottomBar current="people" />)
  const marked = screen.getAllByRole('link').filter(l => l.getAttribute('aria-current') === 'page')
  expect(marked.map(l => l.getAttribute('aria-label'))).toEqual(['My card'])
})

test('icons only: no text or number in the bar (27.12)', () => {
  render(<BottomBar current="lists" />)
  expect(screen.getByRole('navigation').textContent!.trim()).toBe('')
})
