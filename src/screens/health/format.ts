/** Display helpers for measurement values (1 decimal at most). */
export const round1 = (v: number) => Math.round(v * 10) / 10

export function fmtValue(key: string, v: number | null): string {
  if (v == null) return ''
  if (key === 'weight_kg' || key === 'body_fat') return round1(v).toFixed(1)
  return String(round1(v))
}

export function fmtDelta(d: number): string {
  const r = round1(d)
  if (r === 0) return '0'
  return (r > 0 ? '+' : '−') + String(Math.abs(r))
}

/** yyyy-mm-dd → dd.mm.yyyy (or dd.mm when short). */
export function fmtDate(iso: string, short = false): string {
  const [y, m, d] = iso.split('-')
  return short ? `${d}.${m}` : `${d}.${m}.${y}`
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** yyyy-mm-dd → "23 Nov", with the year when it is not today's year. */
export function shortDay(iso: string, today: string): string {
  const [y, m, d] = iso.split('-')
  return `${Number(d)} ${MON[Number(m) - 1]}${y === today.slice(0, 4) ? '' : ` ${y}`}`
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000)

/**
 * A week's first and last day: "14 – 20 Dec", "30 Nov – 6 Dec". Week 0 has 6 days
 * (see weekStartOf). `year` adds the year of the last day.
 */
export function weekRange(start: string, week0 = false, year = false): string {
  const a = addDays(start, 0), b = addDays(start, week0 ? 5 : 6)
  const day = (d: Date) => String(d.getUTCDate())
  const mon = (d: Date) => MON[d.getUTCMonth()]
  return `${day(a)}${a.getUTCMonth() === b.getUTCMonth() ? '' : ` ${mon(a)}`} – ${day(b)} ${mon(b)}${year ? ` ${b.getUTCFullYear()}` : ''}`
}

export const QUARTER_MONTHS = ['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec']

/** The quarter that has most of the week's days: the one of its 4th day. */
export function quarterOf(start: string): { year: number; q: number } {
  const mid = addDays(start, 3)
  return { year: mid.getUTCFullYear(), q: Math.floor(mid.getUTCMonth() / 3) + 1 }
}
