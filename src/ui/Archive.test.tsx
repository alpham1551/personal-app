import { fireEvent, render, screen, within } from '@testing-library/preact'
import { Archive } from './Archive'
import { Checkbox } from './Checkbox'

const now = new Date('2026-12-20T12:00:00Z')
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()
type Item = { id: string; title: string; at: string }
const items: Item[] = [
  { id: 'a', title: 'Pay internet bill', at: ago(3) },
  { id: 'b', title: 'Call the landlord', at: ago(3 * 24) },
  { id: 'c', title: 'Old one', at: ago(31 * 24) },
]
const setup = (extra: { forceOpen?: boolean; found?: string | null; list?: Item[] } = {}) => {
  const onUntick = vi.fn()
  render(<Archive items={extra.list ?? items} tickedAt={(t) => t.at} itemKey={(t) => t.id} now={now}
    forceOpen={extra.forceOpen} found={extra.found}
    renderRow={(t, label) => <div><Checkbox checked name={t.title} onChange={() => onUntick(t.id)} />
      <span class="arch__name">{t.title}</span> <span>{label}</span></div>} />)
  return { onUntick }
}

test('collapsed by default: only "Archive · N" (expired items not counted)', () => {
  setup()
  const toggle = screen.getByRole('button', { name: /Archive · 2/ })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText('Pay internet bill')).toBeNull()
  expect(screen.queryByText('Last 24 hours')).toBeNull()
})

test('open: 3 sections with counts, "Nothing" when empty, ticked labels, the note; untick from a row', () => {
  const { onUntick } = setup()
  fireEvent.click(screen.getByRole('button', { name: /Archive · 2/ }))
  expect(screen.getByRole('button', { name: /Archive · 2/ })).toHaveAttribute('aria-expanded', 'true')
  const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
  expect(heads).toEqual(['Last 24 hours1', 'Last 7 days1', 'Last month0'])
  expect(screen.getByText('ticked 3 h ago')).toBeInTheDocument()
  expect(screen.getByText('ticked Thu 17 Dec 2026')).toBeInTheDocument()
  expect(screen.getByText('Nothing')).toBeInTheDocument()
  expect(screen.queryByText('Old one')).toBeNull()
  expect(screen.getByText('Tick the box to put an item back. Items are deleted for good 30 days after you ticked them.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Untick Pay internet bill' }))
  expect(onUntick).toHaveBeenCalledWith('a')
  fireEvent.click(screen.getByRole('button', { name: /Archive · 2/ }))
  expect(screen.queryByText('Pay internet bill')).toBeNull()
})

test('empty archive: "Archive · 0", every section says Nothing', () => {
  setup({ list: [] })
  fireEvent.click(screen.getByRole('button', { name: /Archive · 0/ }))
  expect(screen.getAllByText('Nothing')).toHaveLength(3)
})

test('deep link: forced open and the linked row outlined', () => {
  setup({ forceOpen: true, found: 'b' })
  expect(screen.getByRole('button', { name: /Archive · 2/ })).toHaveAttribute('aria-expanded', 'true')
  const row = screen.getByText('Call the landlord').closest('li')!
  expect(row).toHaveClass('is-found')
  expect(within(screen.getByText('Pay internet bill').closest('li')!).getByText('ticked 3 h ago').closest('li')).not.toHaveClass('is-found')
})
