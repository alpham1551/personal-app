import { expect, test } from 'vitest'
import { EMPTY_SETTINGS } from '../data/settings'
import { isIcon } from '../ui/icons'
import { LIST_ICONS, listLooks } from './looks'

const s = EMPTY_SETTINGS

test('nothing set: the default names and icons', () => {
  const l = listLooks(s)
  expect(l.name).toEqual({ Task: 'Tasks', Recommendation: 'Recommendations', Groceries: 'Groceries' })
  expect(l.icon).toEqual({ Task: 'check', Recommendation: 'star', Groceries: 'cart' })
  expect(l.renamed).toBe(false)
})

test('an own name is used word for word everywhere; the other lists keep theirs', () => {
  const l = listLooks({ ...s, list_looks: { Recommendation: { name: 'Test Us', icon: 'heart' }, Groceries: { name: 'Test Shop', icon: 'wallet' } } })
  expect([l.name.Recommendation, l.heading.Recommendation, l.item.Recommendation, l.icon.Recommendation]).toEqual(['Test Us', 'Test Us', 'Test Us', 'heart'])
  expect([l.name.Groceries, l.icon.Groceries]).toEqual(['Test Shop', 'wallet'])
  expect([l.name.Task, l.item.Task, l.icon.Task]).toEqual(['Tasks', 'Task', 'check'])
  expect(l.renamed).toBe(true)
})

test('only the icon changed: the default wording stays; an unknown icon falls back to the default', () => {
  const l = listLooks({ ...s, list_looks: { Task: { name: 'Tasks', icon: 'flame' }, Recommendation: { name: 'Recommendations', icon: 'not-an-icon' } } })
  expect([l.item.Task, l.icon.Task, l.icon.Recommendation, l.renamed]).toEqual(['Task', 'flame', 'star', false])
})

test('icons offered: all real, no twins, the defaults included', () => {
  expect(new Set(LIST_ICONS).size).toBe(LIST_ICONS.length)
  expect(LIST_ICONS.every(isIcon)).toBe(true)
  for (const n of ['check', 'star', 'cart'] as const) expect(LIST_ICONS).toContain(n)
})
