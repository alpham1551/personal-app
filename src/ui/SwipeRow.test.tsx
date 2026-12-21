import { fireEvent, render, screen } from '@testing-library/preact'
import { SwipeRow } from './SwipeRow'

const drag = (el: HTMLElement, dx: number, dy = 0) => {
  fireEvent.pointerDown(el, { button: 0, clientX: 300, clientY: 100, pointerId: 1 })
  fireEvent.pointerMove(el, { clientX: 300 + dx, clientY: 100 + dy, pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: 300 + dx, clientY: 100 + dy, pointerId: 1 })
}
const setup = () => {
  const onEdit = vi.fn(), onTrash = vi.fn(), onTap = vi.fn(), onSwipeStart = vi.fn()
  render(<>
    <SwipeRow label="Row A" onEdit={onEdit} onTrash={onTrash} onSwipeStart={onSwipeStart}><button type="button" onClick={onTap}>A</button></SwipeRow>
    <SwipeRow label="Row B" onEdit={() => {}} onTrash={() => {}}><button type="button">B</button></SwipeRow>
  </>)
  const [a, b] = screen.getAllByTestId('swipe-row')
  return { a, b, onEdit, onTrash, onTap, onSwipeStart }
}

test('closed: Edit and Trash are hidden and out of the tab order', () => {
  setup()
  expect(screen.queryByRole('button', { name: 'Edit Row A' })).toBeNull()
  expect(document.querySelector('[aria-label="Trash Row A"]')).toHaveAttribute('tabindex', '-1')
})

test('a left swipe past 60 px opens; a short one springs back; vertical movement never swipes', () => {
  const { a, onSwipeStart } = setup()
  drag(a, -40)
  expect(a).not.toHaveClass('is-open')
  drag(a, 0, 40)
  expect(a).not.toHaveClass('is-open')
  drag(a, -100)
  expect(a).toHaveClass('is-open')
  expect(onSwipeStart).toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Edit Row A' })).toHaveAttribute('tabindex', '0')
})

test('the click that ends a drag is not a tap; a tap on an open row closes it', () => {
  const { a, onTap } = setup()
  drag(a, -100)
  fireEvent.click(screen.getByText('A'))
  expect(onTap).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('A'))
  expect(a).not.toHaveClass('is-open')
  fireEvent.click(screen.getByText('A'))
  expect(onTap).toHaveBeenCalledTimes(1)
})

test('one row open at a time; Escape closes; Edit and Trash call back and close', () => {
  const { a, b, onEdit, onTrash } = setup()
  drag(a, -100)
  drag(b, -100)
  expect(a).not.toHaveClass('is-open')
  expect(b).toHaveClass('is-open')
  fireEvent.keyDown(b, { key: 'Escape' })
  expect(b).not.toHaveClass('is-open')
  drag(a, -100)
  fireEvent.click(screen.getByRole('button', { name: 'Edit Row A' }))
  expect(onEdit).toHaveBeenCalledTimes(1)
  expect(a).not.toHaveClass('is-open')
  drag(a, -100)
  fireEvent.click(screen.getByRole('button', { name: 'Trash Row A' }))
  expect(onTrash).toHaveBeenCalledTimes(1)
})
