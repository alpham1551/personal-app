import type { Friend } from '../friends/friends'

let n = 0
/** A made-up friend; ids are valid uuids. */
export function friend(p: Partial<Friend> = {}): Friend {
  n++
  return {
    id: `f0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `Test Person ${n}`, nickname: null,
    birth_day: null, birth_month: null, birth_year: null, bday_task_year: null, city: null, circle: null, closeness: 'Acquaintance',
    know_from: null, work: [], likes: [], dislikes: [], gifts: [], family: null, address: null, email: null, phone: null,
    notes: null, sheet_row: null, created_at: '2026-12-01T10:00:00.000Z',
    together_since: null, details: [], special_dates: [], moments: [], ...p,
  }
}
