import type { Todo } from '../data/todos'
import { ringShare } from './archive'
import type { ListKind } from './kinds'
import type { Item } from './groceries'

// Lists ring and what is left per list (phase 4, D9).

const toBuy = (items: Item[]) => items.filter((i) => i.qty > 0).length

/** What is left in each of the 4 lists (Today's counts row, 21.12). */
export function leftPerList(items: Item[], todos: Todo[]): Record<ListKind, number> {
  const open = (c: Todo['category']) => todos.filter((t) => t.category === c && !t.done).length
  return { Task: open('Task'), Partner: open('Partner'), Recommendation: open('Recommendation'), Groceries: toBuy(items) }
}

/**
 * Today's Lists ring (20.12 rule A): left = open to-dos in all 3 categories + groceries to buy.
 * What was done or bought no longer counts; share = 5 ÷ (5 + left), full only at 0 left.
 */
export function listsSummary(items: Item[], todos: Todo[]): { left: number; share: number } {
  const left = toBuy(items) + todos.filter((t) => !t.done).length
  return { left, share: ringShare(left) }
}
