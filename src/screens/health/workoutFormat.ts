import { peekWeeks } from '../../data/measurements'
import { bucharestTime } from '../../health/measure'
import { hhmm } from '../calories/format'

const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
/** "Thu 17 Dec 2026" for yyyy-mm-dd (day, month, year: 20.12). */
export function fmtDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return dayFmt.format(new Date(Date.UTC(y, m - 1, d))).replace(',', '')
}

/** HH:MM (Bucharest) of an ISO time, '' for none. */
export const timeOf = (iso: string | null) => (iso ? hhmm(new Date(iso)) : '')

/** ISO time of HH:MM on that Bucharest day; null when empty or not a time. */
export function isoAt(day: string, t: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(t)) return null
  const d = bucharestTime(day, t)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Body weight from the newest Measurements week that has one (D3). */
export function latestBodyKg(): number | null {
  const weeks = peekWeeks() ?? []
  const w = [...weeks].sort((a, b) => b.week - a.week).find((x) => x.weight_kg != null)
  return w?.weight_kg ?? null
}

/** "9.5" → 9.5, "9,5" → 9.5, "" → null. */
export function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export const newId = (): string => crypto.randomUUID()
