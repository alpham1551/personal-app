import { vi } from 'vitest'
import { render } from '@testing-library/preact'

const { order, sync, mod } = vi.hoisted(() => {
  const order: string[] = []
  return {
    order,
    sync: { flush: null as null | (() => Promise<void>) },
    mod: (flush: string, pending: string) => ({ [flush]: async () => { order.push(flush); return 0 }, [pending]: () => false }),
  }
})
vi.mock('./measurements', () => mod('flushOutbox', 'measurementsPending'))
vi.mock('./checkins', () => mod('flushCheckins', 'checkinsPending'))
vi.mock('./energyItems', () => mod('flushItems', 'itemsPending'))
vi.mock('./hobbies', () => mod('flushHobbies', 'hobbiesPending'))
vi.mock('./meals', () => mod('flushMeals', 'mealsPending'))
vi.mock('./groceries', () => mod('flushGroceries', 'groceriesPending'))
vi.mock('./todos', () => mod('flushTodos', 'todosPending'))
vi.mock('./friends', () => mod('flushFriends', 'friendsPending'))
vi.mock('./groups', () => mod('flushGroups', 'groupsPending'))
vi.mock('./myPrivate', () => mod('flushPrivate', 'privatePending'))
vi.mock('./myCard', () => mod('flushCard', 'cardPending'))
vi.mock('./workouts', () => mod('flushWorkouts', 'workoutsPending'))
vi.mock('./settings', () => mod('flushSettings', 'settingsPending'))
vi.mock('./outbox', () => ({ installSync: (flush: () => Promise<void>) => { sync.flush = flush; return () => {} } }))
import { OutboxSync } from './OutboxSync'

test('friends are sent before to-dos (a to-do may point at a friend made offline); old Home copy is dropped', async () => {
  localStorage.setItem('cache:home', '{}')
  render(<OutboxSync />)
  await sync.flush!()
  expect(order.indexOf('flushFriends')).toBeLessThan(order.indexOf('flushTodos'))
  expect(localStorage.getItem('cache:home')).toBeNull()
})
