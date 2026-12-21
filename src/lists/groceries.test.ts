import {
  autoAddCandidates, editDistance, enterTop, matchScore, nextName, prefixMatches, sections, shoppingSaturday, suggest, tickItem, untickItem, validName,
  type Group, type Item, type TripLine,
} from './groceries'

// Made-up catalog: three categories (aisle order A, B, C) and two how-often groups.
const g = (id: string, kind: Group['kind'], name: string, position: number): Group => ({ id, kind, name, position })
const groups: Group[] = [
  g('c-b', 'category', 'Test aisle B', 2),
  g('c-a', 'category', 'Test aisle A', 1),
  g('c-c', 'category', 'Test aisle C', 3),
  g('f-always', 'frequency', 'Always buy', 1),
  g('f-needed', 'frequency', 'When needed', 2),
]
const it = (id: string, name: string, category_id: string, position: number, qty = 0, extra: Partial<Item> = {}): Item =>
  ({ id, name, category_id, frequency_id: 'f-needed', position, qty, auto_added: false, ...extra })
const items: Item[] = [
  it('i1', 'Test apples', 'c-a', 1, 0, { frequency_id: 'f-always' }),
  it('i2', 'Test pears', 'c-a', 2, 3),
  it('i3', 'Smântână test', 'c-b', 1, 0),
  it('i4', 'Test bread roll', 'c-b', 2, 1, { frequency_id: 'f-always' }),
]
const ALL = { category: 'all' } as const

describe('sections', () => {
  test('all categories show even when empty, in aisle order (P4.1)', () => {
    const s = sections(items, groups, ALL)
    expect(s.map((x) => x.group.name)).toEqual(['Test aisle A', 'Test aisle B', 'Test aisle C'])
    expect(s[2].items).toEqual([])
    expect(s[2].onList).toBe(0)
  })

  test('items on the list first, then the rest, each by position', () => {
    const s = sections(items, groups, ALL)
    expect(s[0].items.map((x) => x.id)).toEqual(['i2', 'i1'])
    expect(s[1].items.map((x) => x.id)).toEqual(['i4', 'i3'])
    expect(s[0].onList).toBe(1)
  })

  test('a chosen category shows only its section', () => {
    const s = sections(items, groups, { category: 'c-b' })
    expect(s.map((x) => x.group.id)).toEqual(['c-b'])
  })

  test('how often never hides items (filter removed 20.12)', () => {
    const s = sections(items, groups, ALL)
    expect(s[0].items.map((x) => x.id).sort()).toEqual(['i1', 'i2'])
    expect(s[1].items.map((x) => x.id).sort()).toEqual(['i3', 'i4'])
  })
})

describe('suggest', () => {
  test('ignores diacritics ("smantana" finds "Smântână test")', () => {
    expect(suggest('smantana', items).map((x) => x.id)).toEqual(['i3'])
  })

  test('word-prefix, case-insensitive, at most the limit', () => {
    expect(suggest('TEST', items).length).toBe(4)
    expect(suggest('test', items, 2).length).toBe(2)
    expect(suggest('roll', items).map((x) => x.id)).toEqual(['i4'])
    expect(suggest('oll', items)).toEqual([])
    expect(suggest('  ', items)).toEqual([])
  })

  test('exact name first', () => {
    const list = [it('x1', 'Test milk drink', 'c-a', 1), it('x2', 'Test milk', 'c-a', 2)]
    expect(suggest('test milk', list).map((x) => x.id)).toEqual(['x2', 'x1'])
  })

  // 20.12: variations of a name already in the catalog
  const cat = [it('r1', 'Banane', 'c-a', 1), it('r2', 'Ouă', 'c-a', 2), it('r3', 'Lapte de soia', 'c-b', 3), it('r4', 'Roșii cherry', 'c-a', 4), it('r5', 'Iaurt grecesc', 'c-b', 5)]
  const ids = (q: string) => suggest(q, cat).map((x) => x.id)
  test('singular/plural and missing diacritics', () => {
    expect(ids('banana')).toEqual(['r1'])
    expect(ids('oua')).toEqual(['r2'])
    expect(ids('ou')).toEqual(['r2'])
    expect(ids('rosie')).toEqual(['r4'])
  })
  test('typos of 1–2 letters, swapped letters, any word order', () => {
    expect(ids('bananne')).toEqual(['r1'])
    expect(ids('iarut')).toEqual(['r5'])
    expect(ids('grecesc iaurt')).toEqual(['r5'])
    expect(ids('soia lapte')).toEqual(['r3'])
    expect(ids('lapet')).toEqual(['r3'])
  })
  test('no false friends: unrelated words and short garbage match nothing', () => {
    expect(ids('mere')).toEqual([])
    expect(ids('xyz')).toEqual([])
    expect(ids('milk')).toEqual([]) // no translation: AI would be needed
    expect(suggest('pere', [it('m', 'Mere', 'c-a', 1), it('mz', 'Mazăre', 'c-a', 2)])).toEqual([]) // one letter apart, other fruit
    expect(suggest('mala', [it('mz', 'Mazăre', 'c-a', 1), it('ml', 'Mălai', 'c-a', 2)]).map((x) => x.id)[0]).toBe('ml') // the real match ranks first
  })
  test('closer matches rank first', () => {
    expect(matchScore('banane', 'Banane')).toBeGreaterThan(matchScore('banana', 'Banane'))
    expect(matchScore('banana', 'Banane')).toBeGreaterThan(matchScore('bananne', 'Banane'))
    expect(editDistance('iarut', 'iaurt')).toBe(1)
  })
})

describe('prefixMatches (search bar Enter stays strict)', () => {
  const cat = [it('r1', 'Banane', 'c-a', 1), it('r2', 'Mere', 'c-a', 2)]
  test('start of a word only: no typos, no stems', () => {
    expect(prefixMatches('ban', cat).map((x) => x.id)).toEqual(['r1'])
    expect(prefixMatches('bananne', cat)).toEqual([])
    expect(prefixMatches('mers', cat)).toEqual([])
  })
})

describe('enterTop', () => {
  test('empty → none', () => {
    expect(enterTop('   ', items)).toEqual({ kind: 'none' })
  })

  test('exact name (any case, no diacritics) → inc', () => {
    expect(enterTop('test PEARS', items)).toEqual({ kind: 'inc', item: items[1] })
    expect(enterTop('smantana TEST', items)).toEqual({ kind: 'inc', item: items[2] })
  })

  test('anything else → ask for a category with the typed name, tidied (20.12); suggestions are tapped, not entered', () => {
    expect(enterTop('  Test   kumquat ', items)).toEqual({ kind: 'ask', name: 'Test kumquat' })
    expect(enterTop('smant', items)).toEqual({ kind: 'ask', name: 'smant' })
  })

  test('21.12: "Romanian / English" names: either half alone is the same item, never a new one', () => {
    const milk = it('m', 'Test lapte / Test milk', 'c-a', 9)
    const bread = it('c', 'Test pâine neagră / Test dark bread', 'c-a', 10)
    expect(enterTop('test LAPTE', [milk, bread])).toEqual({ kind: 'inc', item: milk })
    expect(enterTop('Test milk', [milk, bread])).toEqual({ kind: 'inc', item: milk })
    expect(enterTop('test paine neagra', [milk, bread])).toEqual({ kind: 'inc', item: bread })
    expect(enterTop('test lapte / test milk', [milk, bread])).toEqual({ kind: 'inc', item: milk })
    expect(enterTop('test lapte praf', [milk, bread])).toEqual({ kind: 'ask', name: 'test lapte praf' })
    expect(suggest('test milk', [bread, milk])[0]).toBe(milk)
  })
})

describe('tick and untick (20.12)', () => {
  const NOW = new Date('2026-12-19T22:30:00Z') // Sun 20 Dec 00:30 in Bucharest
  test('tick: one archive line bought now (Bucharest day), the item off the list and no longer automatic', () => {
    const pears = it('i2', 'Test pears', 'c-a', 2, 3, { auto_added: true })
    const t = tickItem(pears, NOW, 'l1')
    expect(t.line).toEqual({ id: 'l1', item_id: 'i2', name: 'Test pears', qty: 3, bought_at: NOW.toISOString(), day: '2026-12-20' })
    expect(t.item).toEqual({ ...pears, qty: 0, auto_added: false })
  })
  test('untick puts the quantity back, added to any re-added since, at most 99', () => {
    const line = tickItem(it('i2', 'Test pears', 'c-a', 2, 3), NOW, 'l1').line
    expect(untickItem(line, it('i2', 'Test pears', 'c-a', 2, 0)).qty).toBe(3)
    expect(untickItem(line, it('i2', 'Test pears', 'c-a', 2, 2)).qty).toBe(5)
    expect(untickItem(line, it('i2', 'Test pears', 'c-a', 2, 98)).qty).toBe(99)
  })
})

describe('shoppingSaturday', () => {
  test('Saturday → same day', () => {
    expect(shoppingSaturday(new Date('2026-12-19T10:00:00Z'))).toBe('2026-12-19')
  })
  test('Sunday → next Saturday', () => {
    expect(shoppingSaturday(new Date('2026-12-20T10:00:00Z'))).toBe('2026-12-26')
  })
  test('Bucharest midnight edge: Fri 22:30Z in winter is already Saturday', () => {
    expect(shoppingSaturday(new Date('2026-12-18T21:30:00Z'))).toBe('2026-12-19')
    expect(shoppingSaturday(new Date('2026-12-18T22:30:00Z'))).toBe('2026-12-19')
  })
  test('Bucharest midnight edge: Sat 22:30Z in winter is already Sunday', () => {
    expect(shoppingSaturday(new Date('2026-12-19T21:30:00Z'))).toBe('2026-12-19')
    expect(shoppingSaturday(new Date('2026-12-19T22:30:00Z'))).toBe('2026-12-26')
  })
})

describe('autoAddCandidates (P4.3; 20.12: a trip = a Bucharest day with a tick)', () => {
  const NOW = new Date('2026-12-19T08:00:00Z')
  const line = (day: string, item_id: string | null, qty: number, bought_at: string): TripLine =>
    ({ id: `${day}-${bought_at}`, item_id, name: 'Test line', qty, bought_at, day })
  const cat = [it('a', 'Test apples', 'c-a', 1, 0), it('b', 'Test pears', 'c-a', 2, 0), it('c', 'Test bread', 'c-b', 1, 2)]

  test('ticked on 3 days in 30 days → added with the last ticked qty', () => {
    const lines = [
      line('2026-12-01', 'a', 2, '2026-12-01T10:00:00Z'),
      line('2026-12-15', 'a', 5, '2026-12-15T10:00:00Z'),
      line('2026-12-08', 'a', 3, '2026-12-08T10:00:00Z'),
    ]
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([{ item: cat[0], qty: 5 }])
  })

  test('2 days → not added', () => {
    const lines = [line('2026-12-01', 'a', 2, '2026-12-01T10:00:00Z'), line('2026-12-08', 'a', 3, '2026-12-08T10:00:00Z')]
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([])
  })

  test('a tick 31 days ago is not counted', () => {
    const lines = [
      line('2026-11-18', 'a', 2, '2026-11-18T08:00:00Z'),
      line('2026-12-01', 'a', 2, '2026-12-01T10:00:00Z'),
      line('2026-12-08', 'a', 3, '2026-12-08T10:00:00Z'),
    ]
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([])
  })

  test('already on the list → skipped', () => {
    const lines = [0, 1, 2].map((i) => line(`2026-12-1${i}`, 'c', 1, `2026-12-1${i}T10:00:00Z`))
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([])
  })

  test('two ticks on the same day count as one trip', () => {
    const lines = [
      line('2026-12-01', 'b', 1, '2026-12-01T09:00:00Z'),
      line('2026-12-01', 'b', 2, '2026-12-01T17:00:00Z'),
      line('2026-12-08', 'b', 1, '2026-12-08T10:00:00Z'),
    ]
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([])
  })

  test('the stored Bucharest day decides, not the UTC date (22:30Z = next day in Bucharest)', () => {
    const lines = [
      line('2026-12-02', 'b', 1, '2026-12-01T22:30:00Z'),
      line('2026-12-01', 'b', 1, '2026-12-01T10:00:00Z'),
      line('2026-12-08', 'b', 1, '2026-12-08T10:00:00Z'),
    ]
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([{ item: cat[1], qty: 1 }])
  })

  test('qty is at least 1', () => {
    const lines = [0, 1, 2].map((i) => line(`2026-12-1${i}`, 'b', 0, `2026-12-1${i}T10:00:00Z`))
    expect(autoAddCandidates(cat, lines, NOW)).toEqual([{ item: cat[1], qty: 1 }])
  })
})

describe('names', () => {
  test('nextName trims and collapses spaces', () => {
    expect(nextName('  Test   green  tea ')).toBe('Test green tea')
  })
  test('validName: 1–120 chars after trim', () => {
    expect(validName('   ')).toBe(false)
    expect(validName('a')).toBe(true)
    expect(validName('x'.repeat(120))).toBe(true)
    expect(validName('x'.repeat(121))).toBe(false)
  })
})
