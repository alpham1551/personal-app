import { vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/preact'

const gate = vi.hoisted(() => ({ signedIn: true }))
vi.mock('./auth/AuthGate', () => ({ AuthGate: ({ children }: any) => (gate.signedIn ? <>{children}</> : <p>Sign in</p>) }))
vi.mock('./auth/LockGate', () => ({ LockGate: ({ children }: any) => <>{children}</> }))
vi.mock('./data/OutboxSync', () => ({ OutboxSync: () => null }))
vi.mock('./data/settings', async (original) => ({ ...(await original<typeof import('./data/settings')>()), loadSettings: () => Promise.resolve(null) }))
vi.mock('./screens/today/Today', () => ({ Today: () => <main data-testid="today" /> }))
vi.mock('./screens/health/Health', () => ({ Health: () => <main data-testid="health" /> }))
vi.mock('./screens/lists/Lists', () => ({ Lists: () => <main data-testid="lists" /> }))
vi.mock('./screens/friends/Friends', () => ({ Friends: () => <main data-testid="friends" /> }))
vi.mock('./screens/people/MyCard', () => ({ MyCard: () => <main data-testid="card" /> }))
vi.mock('./ui/BottomBar', async (original) => ({ ...(await original<typeof import('./ui/BottomBar')>()), BottomBar: () => <nav /> }))
import { App } from './app'

beforeEach(() => { gate.signedIn = true; location.hash = '' })

test('renders app root', () => {
  render(<App />)
  expect(screen.getByTestId('app-root')).toBeInTheDocument()
})

test('no search bar and no "+" menu on any section (F1, 20.12)', () => {
  for (const route of ['today', 'health', 'lists', 'people', 'friends']) {
    location.hash = `#/${route}`
    const { container } = render(<App />)
    expect(screen.queryByRole('searchbox'), route).toBeNull()
    expect(screen.queryByLabelText('Search'), route).toBeNull()
    expect(screen.queryByLabelText('Add something'), route).toBeNull()
    expect(container.querySelector('.searchbar, .plus-btn, .add-menu'), route).toBeNull()
    cleanup()
  }
})

test('signed out shows the sign-in only', () => {
  gate.signedIn = false
  render(<App />)
  expect(screen.getByText('Sign in')).toBeInTheDocument()
})

test('a new screen opens at the top (20.12: Health opened half way down, on History)', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  location.hash = '#/today'
  render(<App />)
  scrollTo.mockClear()
  await act(async () => { location.hash = '#/health'; dispatchEvent(new HashChangeEvent('hashchange')) })
  expect(await screen.findByTestId('health')).toBeInTheDocument()
  expect(scrollTo).toHaveBeenCalledWith(0, 0)
  scrollTo.mockRestore()
})

