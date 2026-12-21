import { vi } from 'vitest'
import { render, screen, act } from '@testing-library/preact'
import { OfflineBanner } from './OfflineBanner'

test('offline banner', () => {
  const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  render(<OfflineBanner />)
  expect(screen.getByText('Offline · changes will sync')).toBeInTheDocument()
  spy.mockReturnValue(true)
  act(() => { dispatchEvent(new Event('online')) })
  expect(screen.queryByText('Offline · changes will sync')).toBeNull()
  spy.mockRestore()
})
