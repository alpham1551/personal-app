import { average, byDate, checkName, metOn, scoreTone, sortGroups, toGroup } from './groups'

const g = (name: string, scores: [string, number][]) => toGroup({
  id: name, name, member_ids: [], created_at: '2026-12-01T10:00:00.000Z', visits: scores.map(([date, score], i) => ({ key: `k${i}`, date, score, note: '' })),
})

test('first met = the earliest visit; average with one decimal; newest visit first', () => {
  const x = g('A', [['2026-12-10', 8], ['2026-11-02', 7], ['2026-12-20', 7]])
  expect(metOn(x)).toBe('2026-11-02')
  expect(average(x)).toBe(7.3)
  expect(byDate(x.visits).map((v) => v.date)).toEqual(['2026-12-20', '2026-12-10', '2026-11-02'])
  expect(metOn(g('B', []))).toBeNull()
  expect(average(g('B', []))).toBeNull()
})
test('tones at the edges; best first, no score last', () => {
  expect([null, 4.9, 5, 6.9, 7].map(scoreTone)).toEqual([null, 'bad', 'warn', 'warn', 'good'])
  expect(sortGroups([g('None', []), g('Low', [['2026-12-01', 1]]), g('High', [['2026-12-01', 9]])]).map((x) => x.name)).toEqual(['High', 'Low', 'None'])
})
test('broken visits and repeated members are left out', () => {
  const x = toGroup({ id: 'x', name: 'X', member_ids: ['a', 'a', null], created_at: '', visits: [
    { key: 'a', date: '2026-12-01', score: 11 }, { key: 'b', date: '2026-02-31', score: 5 }, null, { key: 'c', date: '2026-12-01', score: 5 }, { key: 'c', date: '2026-12-02', score: 6 }] })
  expect(x.visits).toEqual([{ key: 'c', date: '2026-12-01', score: 5, note: null }])
  expect(x.member_ids).toEqual(['a'])
})
test('names: trimmed, not empty, not used twice, a group may keep its own', () => {
  const all = [g('Chess', [])]
  expect(checkName('  New   one ', all)).toEqual({ name: 'New one', error: '' })
  expect(checkName(' ', all).error).toBeTruthy()
  expect(checkName('chess', all).error).toBeTruthy()
  expect(checkName('chess', all, 'Chess').error).toBe('')
})
