import { createCollection } from './collection'

/** One private line on My card (20.12): an IBAN, an address… Typed in the app only. */
export type PrivateLine = { id: string; label: string; value: string; position: number; created_at: string }

export const PRIVATE_CHANGED = 'private:changed'

const lines = createCollection<PrivateLine>({
  table: 'my_private', columns: 'id,label,value,position,created_at', name: 'private', event: PRIVATE_CHANGED,
  toItem: (r: any) => ({ id: r.id, label: r.label ?? '', value: r.value ?? '', position: Number(r.position ?? 0), created_at: r.created_at }),
  toRow: (l) => ({ id: l.id, label: l.label, value: l.value, position: l.position, created_at: l.created_at }),
  sort: (a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at),
  orderBy: 'position',
})

export const peekPrivate = lines.peek
export const listPrivate = lines.list
export const savePrivate = lines.save
export const deletePrivate = lines.remove
export const flushPrivate = lines.flush
export const privatePending = lines.pending

/** Labels of the two goal texts, in the order shown. They live with the private lines, but My card shows them behind the Goals switch. */
export const GOAL_LABELS = ['1-year goals', '5-year goals'] as const
export type GoalLabel = (typeof GOAL_LABELS)[number]
/** Labels of the value lists, in the order shown. Same as the goals, behind the Values switch. */
export const VALUE_LABELS = ['Personal values', 'Financial values', 'Relational values'] as const
export type ValueLabel = (typeof VALUE_LABELS)[number]
/** True for lines that have their own section, so Private info leaves them out. */
export const hasOwnSection = (l: PrivateLine): boolean => ([...GOAL_LABELS, ...VALUE_LABELS] as string[]).includes(l.label)
/** The position for a new line: after every saved one, goals and values included. */
export const nextPosition = (lines: PrivateLine[]): number => lines.reduce((m, l) => Math.max(m, l.position), 0) + 1
