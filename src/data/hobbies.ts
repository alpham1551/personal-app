import { createCollection } from './collection'
import type { HobbyDef } from '../health/hobbies'

export type Hobby = HobbyDef & { created_at: string }

export const HOBBIES_CHANGED = 'hobbies:changed'

const hobbies = createCollection<Hobby>({
  table: 'hobby', columns: 'id,title,icon,added_on,removed_on,created_at', name: 'hobbies', event: HOBBIES_CHANGED,
  toItem: (r: any) => ({ id: r.id, title: r.title ?? '', icon: r.icon ?? 'star', added_on: r.added_on, removed_on: r.removed_on ?? null, created_at: r.created_at }),
  toRow: (h) => ({ id: h.id, title: h.title, icon: h.icon, added_on: h.added_on, removed_on: h.removed_on, created_at: h.created_at }),
  sort: (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  orderBy: 'created_at',
})

export const peekHobbies = hobbies.peek
export const listHobbies = hobbies.list
export const saveHobby = hobbies.save
export const patchHobby = hobbies.patch
export const flushHobbies = hobbies.flush
export const hobbiesPending = hobbies.pending
