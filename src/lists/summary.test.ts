import type { Todo } from '../data/todos'
import type { Item } from './groceries'
import { bucharestDate } from '../health/measure'
import { listsBadge, listsSummary } from './summary'

// Made-up data. "Now" = Sat 19.12.2026 14:00 Bucharest.
const TODAY = '2026-12-19'
const item = (id: string, qty: number): Item => ({ id, name: `Test item ${id}`, category_id: 'c1', frequency_id: 'f1', position: 1, qty, auto_added: false })
const td = (id: string, p: Partial<Todo> = {}): Todo => ({ id, title: `Test ${id}`, category: 'Task', due: null, done: false, done_at: null, friend_id: null, created_at: '2026-12-01T10:00:00.000Z', ...p })

test('badge = items to buy + open tasks due within 7 days (late included)', () => {
  const items = [item('a', 2), item('b', 1), item('c', 0)]
  const todos = [
    td('late', { due: '2026-12-15' }),
    td('d7', { due: '2026-12-26' }),
    td('d8', { due: '2026-12-27' }),
    td('nodate'),
    td('film', { category: 'Recommendation' }),
  ]
  expect(listsBadge(items, todos, TODAY)).toBe(4)
})

test('20.12: left = open to-dos in all 3 lists (dated or not) + groceries to buy', () => {
  const items = [item('a', 2), item('b', 1), item('c', 0)]
  const todos = [
    td('late', { due: '2026-12-15' }),
    td('d8', { due: '2026-12-27' }),
    td('nodate'),
    td('film', { category: 'Recommendation' }),
    td('talk', { category: 'Partner' }),
    td('done', { done: true, done_at: '2026-12-19T08:00:00Z' }),
  ]
  const s = listsSummary(items, todos)
  expect(s.left).toBe(7)
  expect(s.share).toBeCloseTo(5 / 12)
})

test('20.12: done and bought do not count; the ring rises as items are ticked off', () => {
  const two = listsSummary([item('a', 1)], [td('x')])
  const one = listsSummary([item('a', 0)], [td('x')])
  expect(two).toEqual({ left: 2, share: 5 / 7 })
  expect(one.share).toBeGreaterThan(two.share)
})

test('full ring only at 0 left', () => {
  expect(listsSummary([], [])).toEqual({ left: 0, share: 1 })
  expect(listsSummary([item('a', 0)], [td('t', { done: true, done_at: '2026-12-19T08:00:00Z' })]).share).toBe(1)
  expect(listsSummary([item('a', 1)], []).share).toBeLessThan(1)
})

test('badge is 0 when nothing is open', () => {
  expect(listsBadge([item('a', 0)], [td('t', { due: '2026-12-20', done: true, done_at: '2026-12-19T08:00:00Z' })], TODAY)).toBe(0)
})

test('badge, Bucharest just after midnight: due date counts from the new day', () => {
  // Sat 26 Dec 00:10 Bucharest. A task due Fri 25 Dec is now late; due Sat 2 Jan is day +7.
  const now = new Date('2026-12-25T22:10:00Z')
  const todos = [td('late', { due: '2026-12-25' }), td('d7', { due: '2027-01-02' }), td('d8', { due: '2027-01-03' })]
  expect(listsBadge([], todos, bucharestDate(now))).toBe(2)
})
