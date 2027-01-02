import { fireEvent, render, screen } from '@testing-library/preact'
import { Checkbox } from './Checkbox'
import { SwipeRow } from './SwipeRow'

test('names the action and reports the new state', () => {
  const onChange = vi.fn()
  const { rerender } = render(<Checkbox checked={false} name="Milk" onChange={onChange} />)
  const box = screen.getByRole('button', { name: 'Tick off Milk' })
  expect(box).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(box)
  expect(onChange).toHaveBeenLastCalledWith(true)
  rerender(<Checkbox checked name="Milk" onChange={onChange} />)
  const ticked = screen.getByRole('button', { name: 'Untick Milk' })
  expect(ticked).toHaveAttribute('aria-pressed', 'true')
  expect(ticked).toHaveClass('is-checked')
  fireEvent.click(ticked)
  expect(onChange).toHaveBeenLastCalledWith(false)
})

test('a swipe may start on the box and never ticks it; a plain tap does (2.01.2027)', () => {
  const onSwipeStart = vi.fn(), onChange = vi.fn()
  render(<SwipeRow label="Milk" onEdit={() => {}} onTrash={() => {}} onSwipeStart={onSwipeStart}>
    <div><button type="button">Milk</button><Checkbox checked={false} name="Milk" onChange={onChange} /></div>
  </SwipeRow>)
  const box = screen.getByRole('button', { name: 'Tick off Milk' })
  fireEvent.pointerDown(box, { button: 0, clientX: 30, clientY: 100, pointerId: 1 })
  fireEvent.pointerMove(box, { clientX: -100, clientY: 100, pointerId: 1 })
  fireEvent.pointerUp(box, { clientX: -100, clientY: 100, pointerId: 1 })
  fireEvent.click(box) // the click that ends the swipe
  expect(onSwipeStart).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId('swipe-row')).toHaveClass('is-open')
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(box) // a tap on an open row only closes it
  expect(screen.getByTestId('swipe-row')).not.toHaveClass('is-open')
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(box)
  expect(onChange).toHaveBeenCalledWith(true)
})
