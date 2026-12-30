import { vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/preact'

const loadCard = vi.hoisted(() => vi.fn())
const peekCard = vi.hoisted(() => vi.fn())
const saveCard = vi.hoisted(() => vi.fn())
vi.mock('../../data/myCard', () => ({ loadCard, peekCard, saveCard, CARD_CHANGED: 'card:changed' }))
vi.mock('../../data/myPrivate', async (original) => ({ ...(await original<typeof import('../../data/myPrivate')>()),
  PRIVATE_CHANGED: 'private:changed', peekPrivate: () => null, listPrivate: () => Promise.resolve([]), savePrivate: vi.fn(), deletePrivate: vi.fn(),
}))
vi.mock('../../data/settings', async (original) => {
  const real = await original<typeof import('../../data/settings')>()
  return { ...real, loadSettings: () => Promise.resolve(real.peekSettings()) }
})
import { cardInitials, MyCard } from './MyCard'

// Made-up name and links.
const card = { display_name: 'Sample Person, MSc', title: 'Sample title', linkedin: 'https://www.linkedin.com/in/sample-name/', whatsapp: 'https://wa.me/40700000001', revolut: 'https://revolut.me/samplehandle', photo: null }
const none = { display_name: null, title: null, linkedin: null, whatsapp: null, revolut: null, photo: null }

beforeEach(() => {
  peekCard.mockReset().mockReturnValue(null)
  loadCard.mockReset().mockResolvedValue(card)
  saveCard.mockReset().mockResolvedValue('saved')
})

test('opens on LinkedIn: title line, QR and short link; a tab switches the QR', async () => {
  render(<MyCard />)
  expect(await screen.findByRole('img', { name: 'QR code for LinkedIn: linkedin.com/in/sample-name' })).toBeInTheDocument()
  expect(screen.getByText('Sample title')).toBeInTheDocument()
  expect(screen.getByText('Sample Person, MSc')).toBeInTheDocument()
  expect(screen.getByText('SP')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'LinkedIn' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.click(screen.getByRole('tab', { name: 'WhatsApp' }))
  expect(screen.getByRole('img', { name: 'QR code for WhatsApp: wa.me/40700000001' })).toBeInTheDocument()
})

test('no Relationships button until phase 7b', async () => {
  render(<MyCard />)
  await screen.findByRole('tab', { name: 'LinkedIn' })
  expect(screen.queryByText(/relationships/i)).toBeNull()
})

test('paints the device copy before the server answers (no signal)', () => {
  peekCard.mockReturnValue(card)
  loadCard.mockReturnValue(new Promise(() => {}))
  render(<MyCard />)
  expect(screen.getByRole('img', { name: /QR code for LinkedIn/ })).toBeInTheDocument()
})

test('no links yet: "Add your links", no tabs, no QR; empty title line hidden', async () => {
  loadCard.mockResolvedValue(none)
  render(<MyCard />)
  expect(await screen.findByText('Add your links')).toBeInTheDocument()
  expect(screen.queryByRole('tab')).toBeNull()
  expect(screen.queryByRole('img')).toBeNull()
  expect(document.querySelector('.card-me')).toBeNull()
})

test('initials: first letters of the first two words, titles after a comma ignored', () => {
  expect(cardInitials('Sample Person, MSc')).toBe('SP')
  expect(cardInitials('sample middle person')).toBe('SM')
  expect(cardInitials('Sample')).toBe('S')
})

test('share uses the saved name as its title, or "My card" when there is none', async () => {
  const shareFn = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'share', { configurable: true, value: shareFn })
  const { unmount } = render(<MyCard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
  await waitFor(() => expect(shareFn).toHaveBeenCalledWith({ title: 'Sample Person, MSc', url: card.linkedin }))
  unmount()
  loadCard.mockResolvedValue({ ...card, display_name: null })
  render(<MyCard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
  await waitFor(() => expect(shareFn).toHaveBeenLastCalledWith({ title: 'My card', url: card.linkedin }))
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
})

test('Card details: typed forms become links; a bad one is refused with a reason', async () => {
  loadCard.mockResolvedValue(none)
  render(<MyCard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Card details ›' }))
  const set = (label: RegExp, v: string) => fireEvent.input(screen.getByLabelText(label), { target: { value: v } })
  set(/WhatsApp/, 'twelve')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('WhatsApp: a number or a wa.me link')
  expect(saveCard).not.toHaveBeenCalled()
  set(/^Name/, ' Sample  Person ')
  set(/Title line/, ' Sample title ')
  set(/LinkedIn/, 'linkedin.com/in/sample-name')
  set(/WhatsApp/, 'https://wa.me/40700000001?s=t')
  set(/Revolut/, '@SampleHandle')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(saveCard).toHaveBeenCalledTimes(1))
  expect(saveCard.mock.calls[0][0]).toEqual({ display_name: 'Sample Person', title: 'Sample title', linkedin: 'https://linkedin.com/in/sample-name', whatsapp: 'https://wa.me/40700000001', revolut: 'https://revolut.me/samplehandle' })
  expect(await screen.findByRole('status')).toHaveTextContent('Card saved')
})

test('the search entry "Card details" opens the sheet with the saved values', async () => {
  render(<MyCard params={{ edit: '1' }} />)
  await waitFor(() => expect(screen.getByLabelText(/Revolut/)).toHaveValue('@samplehandle'))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

test('private info sits on My card, hidden behind a switch that starts off (20.12)', async () => {
  render(<MyCard />)
  expect(await screen.findByRole('switch', { name: /Private info/ })).toHaveAttribute('aria-checked', 'false')
})

test('26.12: a saved photo takes the place of the initials; each tab shows its app logo', async () => {
  const photo = 'data:image/webp;base64,AAAA'
  loadCard.mockResolvedValue({ ...card, photo })
  render(<MyCard />)
  await screen.findByRole('tab', { name: 'LinkedIn' })
  expect(document.querySelector('img.card-me__mark')).toHaveAttribute('src', photo)
  expect(screen.queryByText('SP')).toBeNull()
  for (const t of screen.getAllByRole('tab')) expect(t.querySelector('svg')).not.toBeNull()
})

test('30.12: Goals, then Values, sit above Private info', async () => {
  render(<MyCard />)
  await screen.findByRole('switch', { name: /Private info/ })
  expect(screen.getAllByRole('switch').map((s) => s.querySelector('strong')!.textContent)).toEqual(['Goals', 'Values', 'Private info'])
})
