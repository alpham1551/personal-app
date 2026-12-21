import { archiveGroups, archiveSection, isExpired, ringShare, tickedLabel } from './archive'

const now = new Date('2026-12-20T12:00:00Z')
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()

test('ring rule A: share = 5 / (5 + left); full only at 0 left (20.12)', () => {
  expect(ringShare(0)).toBe(1)
  expect(Math.round(ringShare(1) * 100)).toBe(83)
  expect(ringShare(5)).toBe(0.5)
  expect(ringShare(15)).toBe(0.25)
  expect(ringShare(-3)).toBe(1)
  for (let n = 1; n < 200; n++) {
    expect(ringShare(n)).toBeLessThan(ringShare(n - 1))
    expect(ringShare(n)).toBeGreaterThan(0)
  }
})

test('sections by elapsed time since the tick: ≤ 24 h, > 24 h to 7 days, > 7 to 30 days, then expired', () => {
  expect(archiveSection(ago(0), now)).toBe('day')
  expect(archiveSection(ago(24), now)).toBe('day')
  expect(archiveSection(ago(24.01), now)).toBe('week')
  expect(archiveSection(ago(7 * 24), now)).toBe('week')
  expect(archiveSection(ago(7 * 24 + 0.01), now)).toBe('month')
  expect(archiveSection(ago(30 * 24), now)).toBe('month')
  expect(archiveSection(ago(30 * 24 + 0.01), now)).toBeNull()
})

test('a phone clock ahead counts as just now; a broken time is never shown and never expires', () => {
  expect(archiveSection(ago(-2), now)).toBe('day')
  expect(tickedLabel(ago(-2), now)).toBe('ticked just now')
  expect(archiveSection('not a date', now)).toBeNull()
  expect(isExpired('not a date', now)).toBe(false)
})

test('expired = more than 30 days since the tick', () => {
  expect(isExpired(ago(30 * 24), now)).toBe(false)
  expect(isExpired(ago(30 * 24 + 0.01), now)).toBe(true)
})

test('ticked label: just now under 1 h, whole hours under 24 h, then the full Bucharest date', () => {
  expect(tickedLabel(ago(0.5), now)).toBe('ticked just now')
  expect(tickedLabel(ago(1), now)).toBe('ticked 1 h ago')
  expect(tickedLabel(ago(3.9), now)).toBe('ticked 3 h ago')
  expect(tickedLabel(ago(23.9), now)).toBe('ticked 23 h ago')
  expect(tickedLabel('2026-12-17T10:00:00Z', now)).toBe('ticked Thu 17 Dec 2026')
  // 22:30 UTC on the 16th is 00:30 on the 17th in Bucharest
  expect(tickedLabel('2026-12-16T22:30:00Z', now)).toBe('ticked Thu 17 Dec 2026')
})

test('groups: newest tick first in each section, expired left out', () => {
  const items = [
    { id: 'a', at: ago(30) }, { id: 'b', at: ago(2) }, { id: 'c', at: ago(800) },
    { id: 'd', at: ago(1) }, { id: 'e', at: ago(200) }, { id: 'f', at: ago(100) },
  ]
  const g = archiveGroups(items, (t) => t.at, now)
  expect(g.day.map((t) => t.id)).toEqual(['d', 'b'])
  expect(g.week.map((t) => t.id)).toEqual(['a', 'f'])
  expect(g.month.map((t) => t.id)).toEqual(['e'])
})
