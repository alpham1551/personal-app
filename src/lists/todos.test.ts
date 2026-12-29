import type { Todo } from '../data/todos'
import { bucharestDate } from '../health/measure'
import {
  categoryRings, dueChip, dueWithin7, groups, longDay, shortDay, todoStatus,
  GROUP_NAME, KIND_LABEL, SHORT, TODO_CATEGORIES,
} from './todos'

// Made-up to-dos. "Today" = Sat 19.12.2026 (Bucharest).
const TODAY = '2026-12-19'
let n = 0
const todo = (p: Partial<Todo>): Todo => ({
  id: `t${++n}`, title: `Test ${n}`, category: 'Task', due: null, done: false, done_at: null, friend_id: null,
  created_at: `2026-12-01T10:00:${String(n % 60).padStart(2, '0')}.000Z`, ...p,
})

test('2 to-do lists: Tasks and Recommendations', () => {
  expect([...TODO_CATEGORIES]).toEqual(['Task', 'Recommendation'])
  expect(SHORT).toEqual({ Task: 'Tasks', Recommendation: 'Recommendations' })
  expect(GROUP_NAME).toEqual({ Task: 'Tasks', Recommendation: 'Recommendations' })
  expect(KIND_LABEL).toEqual({ Task: 'Task', Recommendation: 'Recommendation' })
})

test('status and chips around today (late, today, today yellow, any later day blue)', () => {
  const late = todo({ due: '2026-12-17' })
  const today = todo({ due: TODAY })
  const in3 = todo({ due: '2026-12-22' })
  const in4 = todo({ due: '2026-12-23' })
  const none = todo({})
  const done = todo({ due: '2026-12-17', done: true, done_at: '2026-12-18T09:00:00.000Z' })
  expect([late, today, in3, in4, none, done].map((t) => todoStatus(t, TODAY))).toEqual(['late', 'today', 'later', 'later', 'calm', 'done'])
  expect([late, today, in3, in4, none, done].map((t) => dueChip(t, TODAY))).toEqual(['2d late', 'Today', 'in 3d', 'in 4d', '', 'Done'])
})

test('day labels', () => {
  expect(shortDay('2026-12-21')).toBe('Mon 21')
  expect(longDay('2026-12-21')).toBe('Mon 21 Dec 2026')
  expect(longDay('2027-01-01')).toBe('Fri 1 Jan 2027')
})

test('27.12: every list can carry a date, so a Recommendation row can be late or due today', () => {
  const gf = todo({ category: 'Recommendation', due: '2026-12-17' })
  const rec = todo({ category: 'Recommendation', due: TODAY })
  expect([gf, rec].map((t) => todoStatus(t, TODAY))).toEqual(['late', 'today'])
  expect([gf, rec].map((t) => dueChip(t, TODAY))).toEqual(['2d late', 'Today'])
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
  expect(r.map((x) => x.category)).toEqual(['Task', 'Recommendation'])
  expect(r[0]).toEqual({ category: 'Task', left: 5, share: 0.5 })
  expect(r[1]).toEqual({ category: 'Recommendation', left: 1, share: 5 / 6 })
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
  expect(dueWithin7(list, TODAY).map((t) => t.id)).toEqual(['late', 'movie', 'today', 'p7']) // same day: newest first
})

test('Bucharest just after midnight counts as the new day', () => {
  // 22:30Z on Sat 19 Dec = 00:30 Sun 20 Dec in Bucharest (winter, UTC+2).
  const today = bucharestDate(new Date('2026-12-19T22:30:00Z'))
  expect(today).toBe('2026-12-20')
  const t = todo({ due: '2026-12-19' })
  expect(todoStatus(t, today)).toBe('late')
  expect(dueChip(t, today)).toBe('1d late')
})
