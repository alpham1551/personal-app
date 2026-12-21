import { vi } from 'vitest'
import { render, screen } from '@testing-library/preact'
import { friend } from '../../test/friendFixture'

// Review 20.12: a device copy written before details / special dates / times together existed must not crash
// Friends. The real data layer runs here, offline (every request fails to reach the server). Made-up people.
vi.mock('../../data/supabase', () => ({
  supabase: { from: () => { throw new TypeError('Failed to fetch') }, auth: { onAuthStateChange: () => {} } },
}))
import { Friends } from './Friends'

const old = (p: Parameters<typeof friend>[0]) => {
  const { details: _d, special_dates: _s, moments: _m, together_since: _t, ...row } = friend(p)
  return row
}
const ana = old({ name: 'Test Ana Pop', circle: 'Partner', birth_day: 24, birth_month: 12 })
const queued = old({ name: 'Test Bob Queued' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
  localStorage.clear()
  localStorage.setItem('cache:friends', JSON.stringify([ana]))
  // Made offline under the old version and still waiting to be sent.
  localStorage.setItem('outbox:friends', JSON.stringify([{ op: 'upsert', row: queued }]))
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
})
afterEach(() => { vi.useRealTimers(); Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }) })

test('list: an old device copy and an old queued friend show, search works', async () => {
  render(<Friends />)
  expect(await screen.findByText('2 people')).toBeInTheDocument()
  expect(screen.getByText('Test Ana Pop')).toBeInTheDocument()
  expect(screen.getByText('Test Bob Queued')).toBeInTheDocument()
  expect(screen.getByLabelText('Birthday in 4 days')).toBeInTheDocument()
})

test('profile of an old-copy friend opens with empty special dates, details and times together', async () => {
  render(<Friends id={ana.id} />)
  expect(await screen.findByRole('heading', { name: 'Test Ana Pop', level: 1 })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Special dates' })).toHaveTextContent('+ Add a date')
  expect(screen.getByRole('region', { name: 'Details' })).toHaveTextContent('Nothing yet')
  expect(screen.getByRole('region', { name: 'Times together' })).toHaveTextContent('+ Add a time')
})
