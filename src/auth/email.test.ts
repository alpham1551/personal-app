import { normalizeEmail } from './email'

test('gmail addresses lose dots, +tags and capitals', () => {
  expect(normalizeEmail(' Sample.Person@Gmail.com ')).toBe('sampleperson@gmail.com')
  expect(normalizeEmail('s.a.m.p.l.e.person+app@gmail.com')).toBe('sampleperson@gmail.com')
  expect(normalizeEmail('sampleperson@googlemail.com')).toBe('sampleperson@gmail.com')
})

test('other domains keep dots and tags, only case and spaces change', () => {
  expect(normalizeEmail(' First.Last+x@Example.com ')).toBe('first.last+x@example.com')
})
