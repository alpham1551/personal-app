import type { TodoCategory } from '../data/todos'
import type { IconName } from '../ui/icons'
import { TODO_CATEGORIES } from './todos'

/** The 4 lists on the Lists screen: the 3 to-do lists and Groceries (21.12). */
export type ListKind = TodoCategory | 'Groceries'
export const LIST_KINDS: readonly ListKind[] = [...TODO_CATEGORIES, 'Groceries']
export const LIST_ICON: Record<ListKind, IconName> = { Task: 'check', Partner: 'chat', Recommendation: 'star', Groceries: 'cart' }

/** Route tab of each list: "#/lists/<tab>" opens it. */
export const LIST_TAB: Record<ListKind, string> = { Task: 'todos', Partner: 'partner', Recommendation: 'recommendations', Groceries: 'groceries' }
/** The list a route tab opens; Tasks for none or an unknown one. */
export const kindOfTab = (tab: string | undefined): ListKind => LIST_KINDS.find((k) => LIST_TAB[k] === tab) ?? 'Task'
