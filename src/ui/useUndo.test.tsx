import { act, fireEvent, render, screen } from '@testing-library/preact'
import { useUndo, UNDO_MS } from './useUndo'

function Demo({ undo }: { undo: () => void }) {
  const [offer, line] = useUndo()
  return <><button type="button" onClick={() => offer('Milk deleted', undo)}>Trash</button>{line}</>
}

test('the Undo line stays 5 seconds, then goes; Undo calls back once and hides the line', () => {
  vi.useFakeTimers()
  const undo = vi.fn()
  render(<Demo undo={undo} />)
  fireEvent.click(screen.getByText('Trash'))
  expect(screen.getByRole('status')).toHaveTextContent('Milk deleted · Undo')
  act(() => { vi.advanceTimersByTime(UNDO_MS - 1) })
  expect(screen.getByRole('status')).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(1) })
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByText('Trash'))
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(undo).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('status')).toBeNull()
  vi.useRealTimers()
})
