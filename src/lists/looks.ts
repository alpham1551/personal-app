import type { TodoCategory } from '../data/todos'
import type { Settings } from '../data/settings'
import { ITEM_ICONS } from '../health/checkIcons'
import { isIcon, type IconName } from '../ui/icons'
import { LIST_ICON, LIST_KINDS, type ListKind } from './kinds'
import { GROUP_NAME, KIND_LABEL, SHORT } from './todos'

// 25.12: the owner can rename a list and change its icon. Only what is shown changes, never the stored list key.

/** Longest name that fits under a ring on a phone ("Recommendations"). */
export const NAME_MAX = 15

/** The icons offered for a list: the defaults first, then the Life energy set and a few more. */
export const LIST_ICONS: IconName[] = [...new Set<IconName>([...LIST_KINDS.map((k) => LIST_ICON[k]), ...ITEM_ICONS, 'lists', 'cake', 'today', 'card'])]

export type ListLooks = {
  /** Rings, buttons, Today. */
  name: Record<ListKind, string>
  /** Heading above the to-dos. */
  heading: Record<TodoCategory, string>
  /** One item of the list ("Task"), in the "What is it?" pop-up. */
  item: Record<TodoCategory, string>
  icon: Record<ListKind, IconName>
  /** At least one to-do list has its own name. */
  renamed: boolean
}

/** Names and icons of the 3 lists: the owner's own where set (used word for word), else the defaults. */
export function listLooks(s: Settings): ListLooks {
  const looks: ListLooks = {
    name: { ...SHORT, Groceries: 'Groceries' }, heading: { ...GROUP_NAME }, item: { ...KIND_LABEL }, icon: { ...LIST_ICON }, renamed: false,
  }
  for (const k of LIST_KINDS) {
    const own = s.list_looks?.[k]
    if (!own) continue
    if (isIcon(own.icon)) looks.icon[k] = own.icon
    if (own.name === looks.name[k]) continue // only the icon was changed: keep "Task" for one item
    looks.name[k] = own.name
    if (k !== 'Groceries') { looks.heading[k] = own.name; looks.item[k] = own.name; looks.renamed = true }
  }
  return looks
}
