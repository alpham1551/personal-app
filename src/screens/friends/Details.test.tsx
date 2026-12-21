import { render, screen } from '@testing-library/preact'
import { Details, firstUrl } from './Details'

describe('Details links (20.12)', () => {
  it('finds the first http(s) link in a line', () => {
    expect(firstUrl('see https://example.com/a?b=1 and http://x.org')).toBe('https://example.com/a?b=1')
    expect(firstUrl('(http://leek.example.com/) and more')).toBe('http://leek.example.com/')
    expect(firstUrl('no link here')).toBeNull()
  })

  it('a line with a link gets an Open link beside its edit button, a plain line does not', () => {
    render(<Details onSave={() => {}} details={[
      { section: 'Links', label: 'Her sheet', value: 'https://docs.example.com/d/abc/edit' },
      { section: 'Childhood', label: 'Toy', value: 'A doll' },
    ]} />)
    const open = screen.getByRole('link', { name: 'Open Her sheet' })
    expect(open.getAttribute('href')).toBe('https://docs.example.com/d/abc/edit')
    expect(open.getAttribute('target')).toBe('_blank')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Her sheet/ })).toBeTruthy()
  })
})
