import { dateLabel, findDate, suggestDates, withoutDate } from './typedDate'

const TODAY = '2026-12-19'
/** [date, text left] for what Enter would save. */
const read = (text: string, ignored: string[] = []) => {
  const h = findDate(text, TODAY, ignored)
  return h ? [h.iso, withoutDate(text, h)] : null
}

test.each([
  ['Test call tomorrow', '2026-12-20', 'Test call'],
  ['TODAY test call', '2026-12-19', 'test call'],
  ['Test call the day after tomorrow', '2026-12-21', 'Test call'],
  ['Test call mâine', '2026-12-20', 'Test call'],
  ['Test plată până poimâine', '2026-12-21', 'Test plată'],
  ['Astăzi test', '2026-12-19', 'test'],
  ['Test 24 dec', '2026-12-24', 'Test'],
  ['Test on 24 December at 10', '2026-12-24', 'Test at 10'],
  ['Test 24th of dec.', '2026-12-24', 'Test'],
  ['Test Dec 24, 2027', '2027-12-24', 'Test'],
  ['Test 24dece', '2026-12-24', 'Test'],
  ['Test pe 3 ianuarie', '2027-01-03', 'Test'],
  ['Test 2 mai', '2027-05-02', 'Test'],
  ['Test 24.12', '2026-12-24', 'Test'],
  ['Test 24/12/27', '2027-12-24', 'Test'],
  ['Test 2027-02-03', '2027-02-03', 'Test'],
  ['Test 19 dec', '2026-12-19', 'Test'], // today counts
  ['Test 18 dec', '2027-12-18', 'Test'], // gone by: next year
  ['Test 29 feb', '2028-02-29', 'Test'],
  ['Test (tomorrow), then more', '2026-12-20', 'Test, then more'],
  ['Test form of 20 dec tomorrow', '2026-12-20', 'Test form of 20 dec'], // the last one counts
  ['tomorrow', '2026-12-20', ''],
])('%s → %s, "%s"', (text, day, left) => expect(read(text)).toEqual([day, left]))

test.each([
  'Test plumber', "Tomorrow's test", 'todays test', 'Buy 1.5 l milk', 'Open 24/7', 'Call Tom', 'Test 31 feb', 'Test 10.30',
  '2 mai mari', 'pentru 2 noi', 'Buy 2 marks', 'In may', 'Test 10-12 people', 'v24.12', 'Test 45 dec', '',
])('no date in "%s"', (text) => expect(read(text)).toBeNull())

test('a phrase the user kept as text is left alone, whole', () => {
  expect(read('The Day After Tomorrow', ['the day after tomorrow'])).toBeNull()
  expect(read('Tomorrow show 24 dec', ['24 dec'])).toEqual(['2026-12-20', 'show 24 dec'])
})

test('a half-typed last word suggests the date', () => {
  const s = (t: string) => suggestDates(t, TODAY).map((g) => [g.iso, t + g.rest])
  expect(s('Call tom')).toEqual([['2026-12-20', 'Call tomorrow']])
  expect(s('Call Tod')).toEqual([['2026-12-19', 'Call Today']])
  expect(s('Sună mâin')).toEqual([['2026-12-20', 'Sună mâine']])
  expect(s('Test 24 de')).toEqual([['2026-12-24', 'Test 24 december']])
  expect(s('Test 24 ju')).toEqual([['2027-06-24', 'Test 24 june'], ['2027-07-24', 'Test 24 july']])
  // The finished text reads as the date that was offered.
  for (const t of ['Call tom', 'Sună mâin', 'Test 24 de', 'Test 24 ju', 'Test 3 ia']) for (const g of suggestDates(t, TODAY)) expect(findDate(`${t}${g.rest} `, TODAY)?.iso).toBe(g.iso)
  for (const t of ['Call to', 'Call tom ', 'Call mai', 'Test 2 l', 'custom', 'Call tomorrow', 'Test 24 dec', '']) expect(s(t)).toEqual([])
})

test('the label names today and tomorrow, always with the full date', () => {
  expect([TODAY, '2026-12-20', '2027-12-18'].map((d) => dateLabel(d, TODAY))).toEqual(
    ['Today · Sat 19 Dec 2026', 'Tomorrow · Sun 20 Dec 2026', 'Sat 18 Dec 2027'])
})
