import { expect, test } from 'vitest'
import { EMPTY_SETTINGS } from '../data/settings'
import { isIcon } from '../ui/icons'
import { LIST_ICONS, listLooks } from './looks'

const s = { ...EMPTY_SETTINGS, partner_list_label: 'Test Partner' }

test('nothing set: the default names and icons', () => {
  const l = listLooks(s)
  expect(l.name).toEqual({ Task: 'Tasks', Partner: 'Test Partner', Recommendation: 'Recommendations', Groceries: 'Groceries' })
  expect(l.heading.Partner).toBe('Test Partner conversations')
  expect(l.icon).toEqual({ Task: 'check', Partner: 'chat', Recommendation: 'star', Groceries: 'cart' })
  expect(l.renamed).toBe(false)
})

test('an own name is used word for word everywhere; the other lists keep theirs', () => {
  const l = listLooks({ ...s, list_looks: { Partner: { name: 'Test Us', icon: 'heart' }, Groceries: { name: 'Test Shop', icon: 'wallet' } } })
  expect([l.name.Partner, l.heading.Partner, l.item.Partner, l.icon.Partner]).toEqual(['Test Us', 'Test Us', 'Test Us', 'heart'])
  expect([l.name.Groceries, l.icon.Groceries]).toEqual(['Test Shop', 'wallet'])
  expect([l.name.Task, l.item.Task, l.icon.Task]).toEqual(['Tasks', 'Task', 'check'])
  expect(l.renamed).toBe(true)
})

test('only the icon changed: the default wording stays; an unknown icon falls back to the default', () => {
  const l = listLooks({ ...s, list_looks: { Task: { name: 'Tasks', icon: 'flame' }, Recommendation: { name: 'Recommendations', icon: 'not-an-icon' } } })
  expect([l.item.Task, l.icon.Task, l.icon.Recommendation, l.renamed]).toEqual(['Task', 'flame', 'star', false])
})

test('icons offered: all real, no twins, the 4 defaults included', () => {
  expect(new Set(LIST_ICONS).size).toBe(LIST_ICONS.length)
  expect(LIST_ICONS.every(isIcon)).toBe(true)
  for (const n of ['check', 'chat', 'star', 'cart'] as const) expect(LIST_ICONS).toContain(n)
})
