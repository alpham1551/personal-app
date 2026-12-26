import { isIsoDate } from './friends'

/** One time with a group: the day, how it felt from 1 to 10, and a few words (optional). */
export type Visit = { key: string; date: string; score: number; note: string | null }
export type SocialGroup = { id: string; name: string; member_ids: string[]; visits: Visit[]; created_at: string }

export const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
const isScore = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 10

/** Broken entries are left out, never shown half-filled. */
export function toGroup(r: any): SocialGroup {
  const seen = new Set<string>()
  const visits: Visit[] = []
  for (const v of Array.isArray(r.visits) ? r.visits : []) {
    if (!v || typeof v.key !== 'string' || seen.has(v.key) || !isIsoDate(v.date) || !isScore(v.score)) continue
    seen.add(v.key)
    visits.push({ key: v.key, date: v.date, score: v.score, note: typeof v.note === 'string' && v.note.trim() ? v.note : null })
  }
  return {
    id: r.id, name: r.name ?? '', created_at: r.created_at, visits,
    member_ids: [...new Set<string>((Array.isArray(r.member_ids) ? r.member_ids as unknown[] : []).filter((x): x is string => typeof x === 'string'))],
  }
}

/** Newest first. */
export const byDate = (visits: Visit[]): Visit[] => [...visits].sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key))

/** The day of the first time together, or null. */
export const metOn = (g: Pick<SocialGroup, 'visits'>): string | null =>
  g.visits.reduce<string | null>((first, v) => (first === null || v.date < first ? v.date : first), null)

/** Average score with one decimal, or null before the first visit. */
export const average = (g: Pick<SocialGroup, 'visits'>): number | null =>
  g.visits.length ? Math.round((g.visits.reduce((n, v) => n + v.score, 0) / g.visits.length) * 10) / 10 : null

export type ScoreTone = 'good' | 'warn' | 'bad' | null
/** The app's status colours: 7 and up blue, 5 to 6.9 yellow, under 5 red, no score yet dark. */
export const scoreTone = (n: number | null): ScoreTone => (n === null ? null : n >= 7 ? 'good' : n >= 5 ? 'warn' : 'bad')

/** Best felt first; groups without a score last; then A to Z. */
export const sortGroups = <T extends SocialGroup>(gs: T[]): T[] =>
  [...gs].sort((a, b) => (average(b) ?? 0) - (average(a) ?? 0) || a.name.localeCompare(b.name, 'ro'))

/** A clean name, or the reason it cannot be used. */
export function checkName(raw: string, groups: SocialGroup[], self?: string): { name: string; error: string } {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name.length < 1 || name.length > 80) return { name, error: 'Name: 1 to 80 characters' }
  if (groups.some((g) => g.id !== self && g.name.toLowerCase() === name.toLowerCase())) return { name, error: `You already have a group called ${name}` }
  return { name, error: '' }
}
