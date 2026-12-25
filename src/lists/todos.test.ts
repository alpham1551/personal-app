import type { Todo } from '../data/todos'
import { bucharestDate } from '../health/measure'
import {
  categoryRings, dueChip, dueOf, dueWithin7, groups, longDay, partnerId, shortDay, todoStatus, withPartner,
  groupNames, kindLabels, shortNames, GROUP_NAME, KIND_LABEL, SHORT, TODO_CATEGORIES,
} from './todos'

// Made-up to-dos. "Today" = Sat 19.12.2026 (Bucharest).
const TODAY = '2026-12-19'
let n = 0
const todo = (p: Partial<Todo>): Todo => ({
  id: `t${++n}`, title: `Test ${n}`, category: 'Task', due: null, done: false, done_at: null, friend_id: null,
  created_at: `2026-12-01T10:00:${String(n % 60).padStart(2, '0')}.000Z`, ...p,
})

test('3 categories: Task, Partner, Recommendations; the partner list is named by the label (neutral when unset)', () => {
  expect([...TODO_CATEGORIES]).toEqual(['Task', 'Partner', 'Recommendation'])
  expect(SHORT).toEqual({ Task: 'Tasks', Partner: 'Partner', Recommendation: 'Recommendations' })
  expect(GROUP_NAME).toEqual({ Task: 'Tasks', Partner: 'Partner conversations', Recommendation: 'Recommendations' })
  expect(KIND_LABEL.Partner).toBe('Partner conversations')
  // Made-up label.
  expect(shortNames('Test Partner').Partner).toBe('Test Partner')
  expect(groupNames('Test Partner').Partner).toBe('Test Partner conversations')
  expect(kindLabels('Test Partner')).toEqual({ Task: 'Task', Partner: 'Test Partner conversations', Recommendation: 'Recommendation' })
})

test('partner list: own group after Tasks, counted "N to go" like Recommendations, own filter, own ring, never in the 7-day tasks', () => {
  const list = [
    todo({ id: 'g1', category: 'Partner' }),
    todo({ id: 'g2', category: 'Partner', done: true, done_at: '2026-12-18T09:00:00.000Z' }),
    todo({ id: 'b', category: 'Recommendation' }),
    todo({ id: 'gdue', category: 'Partner', due: '2026-12-20' }),
  ]
  expect(groups(list, 'all').map((g) => [g.name, g.count])).toEqual([['Partner conversations', '2 to go'], ['Recommendations', '1 to go']])
  expect(groups(list, 'all', groupNames('Test Partner'))[0].name).toBe('Test Partner conversations')
  // An old dated partner row sorts as undated (only tasks carry a date, 20.12): newest first.
  expect(groups(list, 'Partner').map((g) => g.items.map((t) => t.id))).toEqual([['gdue', 'g1']])
  expect(categoryRings(list)[1]).toEqual({ category: 'Partner', left: 2, share: 5 / 7 })
  expect(dueWithin7(list, TODAY)).toEqual([])
})

test('status and chips around today (late, today, in 3d soon, in 4d calm)', () => {
  const late = todo({ due: '2026-12-17' })
  const today = todo({ due: TODAY })
  const in3 = todo({ due: '2026-12-22' })
  const in4 = todo({ due: '2026-12-23' })
  const none = todo({})
  const done = todo({ due: '2026-12-17', done: true, done_at: '2026-12-18T09:00:00.000Z' })
  expect([late, today, in3, in4, none, done].map((t) => todoStatus(t, TODAY))).toEqual(['late', 'soon', 'soon', 'calm', 'calm', 'done'])
  expect([late, today, in3, in4, none, done].map((t) => dueChip(t, TODAY))).toEqual(['2d late', 'Today', 'in 3d', 'in 4d', '', 'Done'])
})

test('day labels', () => {
  expect(shortDay('2026-12-21')).toBe('Mon 21')
  expect(longDay('2026-12-21')).toBe('Mon 21 Dec 2026')
  expect(longDay('2027-01-01')).toBe('Fri 1 Jan 2027')
})

test('only tasks carry a date (20.12): an old dated Partner / Recommendation row is never late or soon', () => {
  const gf = todo({ category: 'Partner', due: '2026-12-17' })
  const rec = todo({ category: 'Recommendation', due: TODAY })
  expect([gf, rec].map((t) => todoStatus(t, TODAY))).toEqual(['calm', 'calm'])
  expect([gf, rec].map((t) => dueChip(t, TODAY))).toEqual(['', ''])
  expect([gf, rec].map(dueOf)).toEqual([null, null])
  expect(dueOf(todo({ due: TODAY }))).toBe(TODAY)
})

test('groups: open items only, ticked ones are in the archive (20.12)', () => {
  const list = [
    todo({ id: 'm1', category: 'Recommendation', title: 'Film A' }),
    todo({ id: 'b1', category: 'Recommendation', title: 'Book A', done: true, done_at: '2026-12-18T09:00:00.000Z' }),
    todo({ id: 'b2', category: 'Recommendation', title: 'Book B' }),
    todo({ id: 'tUndated', title: 'No date' }),
    todo({ id: 'tDone', due: '2026-12-18', done: true, done_at: '2026-12-18T09:00:00.000Z' }),
    todo({ id: 'tLater', due: '2026-12-30' }),
    todo({ id: 'tLate', due: '2026-12-15' }),
  ]
  const g = groups(list, 'all')
  expect(g.map((x) => x.name)).toEqual(['Tasks', 'Recommendations'])
  expect(g[0].items.map((t) => t.id)).toEqual(['tLate', 'tLater', 'tUndated'])
  expect(g[0].count).toBe('soonest first')
  expect(g[1].items.map((t) => t.id)).toEqual(['b2', 'm1'])
  expect(g[1].count).toBe('2 to go')
  // Every item ticked: the group is gone.
  expect(groups([todo({ done: true, done_at: '2026-12-18T09:00:00.000Z' })], 'all')).toEqual([])
})

test('groups: filter keeps one category; empty groups omitted', () => {
  const list = [todo({ category: 'Recommendation' }), todo({ category: 'Recommendation' })]
  expect(groups(list, 'Recommendation').map((x) => x.name)).toEqual(['Recommendations'])
  expect(groups(list, 'Task')).toEqual([])
  expect(groups(list, 'all').map((x) => x.name)).toEqual(['Recommendations'])
  expect(groups([], 'all')).toEqual([])
})

test('category rings: items left, ring = 5 ÷ (5 + left), full only at 0 left (20.12 rule A)', () => {
  const list = [
    todo({ category: 'Recommendation', done: true, done_at: '2026-12-18T09:00:00.000Z' }),
    todo({ category: 'Recommendation' }),
    ...Array.from({ length: 5 }, () => todo({})),
  ]
  const r = categoryRings(list)
  expect(r.map((x) => x.category)).toEqual(['Task', 'Partner', 'Recommendation'])
  expect(r[0]).toEqual({ category: 'Task', left: 5, share: 0.5 })
  expect(r[1]).toEqual({ category: 'Partner', left: 0, share: 1 })
  expect(r[2]).toEqual({ category: 'Recommendation', left: 1, share: 5 / 6 })
})

test('dueWithin7 includes late and day +7, excludes +8 and undated', () => {
  const list = [
    todo({ id: 'p7', due: '2026-12-26' }),
    todo({ id: 'p8', due: '2026-12-27' }),
    todo({ id: 'late', due: '2026-12-10' }),
    todo({ id: 'none' }),
    todo({ id: 'today', due: TODAY }),
    todo({ id: 'done', due: TODAY, done: true, done_at: '2026-12-19T08:00:00.000Z' }),
    todo({ id: 'movie', category: 'Recommendation', due: TODAY }),
  ]
  expect(dueWithin7(list, TODAY).map((t) => t.id)).toEqual(['late', 'today', 'p7'])
})

test('Bucharest just after midnight counts as the new day', () => {
  // 22:30Z on Sat 19 Dec = 00:30 Sun 20 Dec in Bucharest (winter, UTC+2).
  const today = bucharestDate(new Date('2026-12-19T22:30:00Z'))
  expect(today).toBe('2026-12-20')
  const t = todo({ due: '2026-12-19' })
  expect(todoStatus(t, today)).toBe('late')
  expect(dueChip(t, today)).toBe('1d late')
})

// Partner-list to-dos link to the one friend whose circle is Partner (made-up ids).
test('partnerId: exactly one Partner, else null', () => {
  const a = { id: 'a', circle: 'Partner' }, b = { id: 'b', circle: 'Close friends' }, c = { id: 'c', circle: null }
  expect(partnerId([b, a, c])).toBe('a')
  expect(partnerId([b, c])).toBeNull()
  expect(partnerId([a, { id: 'd', circle: 'Partner' }])).toBeNull()
  expect(partnerId([])).toBeNull()
  // Any case, spaces around: still the partner (review 20.12).
  expect(partnerId([b, { id: 'e', circle: ' partner ' }])).toBe('e')
  expect(partnerId([a, { id: 'f', circle: 'PARTNER' }])).toBeNull()
})

test('withPartner: only a partner-list to-do with no friend gets the partner', () => {
  const fs = [{ id: 'p', circle: 'Partner' }]
  expect(withPartner(todo({ category: 'Partner' }), fs).friend_id).toBe('p')
  expect(withPartner(todo({ category: 'Partner', friend_id: 'x' }), fs).friend_id).toBe('x')
  expect(withPartner(todo({ category: 'Recommendation' }), fs).friend_id).toBeNull()
  expect(withPartner(todo({ category: 'Task' }), fs).friend_id).toBeNull()
  expect(withPartner(todo({ category: 'Partner' }), []).friend_id).toBeNull()
})

