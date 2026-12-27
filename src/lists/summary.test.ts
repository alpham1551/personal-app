import type { Todo } from '../data/todos'
import type { Item } from './groceries'
import { listsSummary } from './summary'

// Made-up data.
const item = (id: string, qty: number): Item => ({ id, name: `Test item ${id}`, category_id: 'c1', frequency_id: 'f1', position: 1, qty, auto_added: false })
const td = (id: string, p: Partial<Todo> = {}): Todo => ({ id, title: `Test ${id}`, category: 'Task', due: null, done: false, done_at: null, friend_id: null, created_at: '2026-12-01T10:00:00.000Z', ...p })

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
