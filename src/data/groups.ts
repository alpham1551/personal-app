import { createCollection } from './collection'
import { toGroup, type SocialGroup } from '../friends/groups'

export const GROUPS_CHANGED = 'groups:changed'

const groups = createCollection<SocialGroup>({
  table: 'social_group', columns: 'id,name,member_ids,visits,created_at', name: 'groups', event: GROUPS_CHANGED,
  toItem: toGroup,
  toRow: (g) => ({ id: g.id, name: g.name, member_ids: g.member_ids, visits: g.visits, created_at: g.created_at }),
  sort: (a, b) => a.name.localeCompare(b.name, 'ro'),
  orderBy: 'name',
})

export const peekGroups = groups.peek
export const listGroups = groups.list
export const saveGroup = groups.save
export const patchGroup = groups.patch
/** For the two lists (members, visits): worked out from the latest copy, so two quick taps never undo one another. */
export const patchGroupWith = groups.patchWith
export const deleteGroup = groups.remove
export const flushGroups = groups.flush
export const groupsPending = groups.pending

export const newGroup = (name: string, now: Date): SocialGroup =>
  ({ id: crypto.randomUUID(), name, member_ids: [], visits: [], created_at: now.toISOString() })

/** Put a friend in a group or take them out. */
export const setMember = (groupId: string, friendId: string, on: boolean) => patchGroupWith(groupId, (g) =>
  g.member_ids.includes(friendId) === on ? null
    : { member_ids: on ? [...g.member_ids, friendId] : g.member_ids.filter((x) => x !== friendId) })
