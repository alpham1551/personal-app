import { bucharestDate } from '../health/measure'
import { longDay } from './todos'

// Lists archive rules (20.12). Ticked items wait 30 days in the archive, sorted by WHEN they
// were ticked (not the deadline), then the server deletes them for good (migration 0017).

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
/** 20.12: "keep things for up to 30 days in the archive". */
export const ARCHIVE_DAYS = 30

/**
 * Ring fill from items LEFT, not items done (20.12 rule A): 0 left = full, 1 = 83%, 5 = 50%, 15 = 25%.
 * Full only at 0 left; never below 0 or above 1. Every list ring and the Today Lists ring use it.
 */
export function ringShare(left: number): number {
  return 5 / (5 + Math.max(0, left))
}

export type ArchiveSection = 'day' | 'week' | 'month'
export const ARCHIVE_SECTIONS: readonly { key: ArchiveSection; title: string }[] = [
  { key: 'day', title: 'Last 24 hours' },
  { key: 'week', title: 'Last 7 days' },
  { key: 'month', title: 'Last month' },
]

/** Milliseconds since the tick; NaN for a missing or broken time. */
const elapsed = (tickedAtIso: string, now: Date) => now.getTime() - Date.parse(tickedAtIso)

/**
 * Which archive section a tick belongs to, by elapsed time: ≤ 24 h, > 24 h to 7 days, > 7 to 30 days.
 * null = older than 30 days (expired, about to be deleted) or no usable time. A tick "in the future"
 * (phone clock ahead) counts as just now.
 */
export function archiveSection(tickedAtIso: string, now: Date): ArchiveSection | null {
  const ms = elapsed(tickedAtIso, now)
  if (Number.isNaN(ms)) return null
  if (ms <= DAY_MS) return 'day'
  if (ms <= 7 * DAY_MS) return 'week'
  return ms <= ARCHIVE_DAYS * DAY_MS ? 'month' : null
}

/** Past the 30 days: hide it and drop it from the saved copy. A row without a usable time never expires (same guard as the server). */
export function isExpired(tickedAtIso: string, now: Date): boolean {
  return elapsed(tickedAtIso, now) > ARCHIVE_DAYS * DAY_MS
}

/** "ticked just now" (under 1 h), "ticked 3 h ago" (under 24 h), else "ticked Thu 17 Dec 2026" (Bucharest day). */
export function tickedLabel(tickedAtIso: string, now: Date): string {
  const ms = elapsed(tickedAtIso, now)
  if (!(ms >= HOUR_MS)) return 'ticked just now'
  if (ms < DAY_MS) return `ticked ${Math.floor(ms / HOUR_MS)} h ago`
  return `ticked ${longDay(bucharestDate(new Date(tickedAtIso)))}`
}

/** Items split into the 3 sections, newest tick first; expired items are left out. */
export function archiveGroups<T>(items: readonly T[], tickedAt: (t: T) => string, now: Date): Record<ArchiveSection, T[]> {
  const out: Record<ArchiveSection, T[]> = { day: [], week: [], month: [] }
  const sorted = [...items].sort((a, b) => Date.parse(tickedAt(b)) - Date.parse(tickedAt(a)))
  for (const t of sorted) {
    const s = archiveSection(tickedAt(t), now)
    if (s) out[s].push(t)
  }
  return out
}
