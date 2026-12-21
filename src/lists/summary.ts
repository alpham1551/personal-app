import type { Todo } from '../data/todos'
import { ringShare } from './archive'
import type { ListKind } from './kinds'
import type { Item } from './groceries'
import { dueWithin7 } from './todos'

// Lists ring and badge (phase 4, D8, D9). Dates are Bucharest yyyy-mm-dd strings.

const toBuy = (items: Item[]) => items.filter((i) => i.qty > 0).length

/** D8: grocery items to buy + open tasks due within 7 days (late included). */
export function listsBadge(items: Item[], todos: Todo[], today: string): number {
  return toBuy(items) + dueWithin7(todos, today).length
}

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
