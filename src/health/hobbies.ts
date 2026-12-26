import type { DayChecks } from './checks'

/** One hobby. It counts from `added_on` up to `removed_on` (not included). Practice is a tick of its id on a day. */
export type HobbyDef = { id: string; title: string; icon: string; added_on: string; removed_on: string | null }

/** 0 = not done, 0.5 = half done, 1 = done. */
export type Part = 0 | 0.5 | 1
export type HobbyDay = { done: number; of: number; part: Part }

/** The hobbies that count on a day. */
export const hobbiesOn = <T extends HobbyDef>(hobbies: T[], dayIso: string): T[] =>
  hobbies.filter((h) => dayIso >= h.added_on && (!h.removed_on || dayIso < h.removed_on))

/** Done = every hobby practised that day; half done = at least 40% of them. */
export function hobbyDay(day: DayChecks, dayIso: string, hobbies: HobbyDef[]): HobbyDay {
  const on = hobbiesOn(hobbies, dayIso)
  const done = on.filter((h) => day[h.id] === true).length
  const of = on.length
  return { done, of, part: of === 0 ? 0 : done === of ? 1 : done * 10 >= of * 4 ? 0.5 : 0 }
}
