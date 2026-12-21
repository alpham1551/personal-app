// History grid (F4): which days a Year / Month / Week view shows. Dates are yyyy-mm-dd, weeks run Monday–Sunday.
export type HistoryView = 'year' | 'month' | 'week'
export type Period = { start: string; end: string; title: string }

const DAY = 86_400_000
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MONTH_SHORT = MON

export const toUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
export const toIso = (t: number) => new Date(t).toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => toIso(toUtc(iso) + n * DAY)
/** Monday = 0 … Sunday = 6. */
export const weekdayIdx = (iso: string) => (new Date(toUtc(iso)).getUTCDay() + 6) % 7

export function period(view: HistoryView, anchor: string): Period {
  const y = Number(anchor.slice(0, 4)), m = Number(anchor.slice(5, 7))
  if (view === 'year') return { start: `${y}-01-01`, end: `${y}-12-31`, title: String(y) }
  if (view === 'month') return { start: `${anchor.slice(0, 7)}-01`, end: toIso(Date.UTC(y, m, 0)), title: `${MONL[m - 1]} ${y}` }
  return span(addDays(anchor, -weekdayIdx(anchor)))
}

/** The 7 days that end on `end`, whatever its weekday (21.12: Life energy's Week view). */
export const last7 = (end: string): Period => span(addDays(end, -6))

/** 7 days from `start`, with their title. */
function span(start: string): Period {
  const end = addDays(start, 6)
  const sm = Number(start.slice(5, 7)), em = Number(end.slice(5, 7))
  const title = sm === em
    ? `${Number(start.slice(8))}–${Number(end.slice(8))} ${MON[em - 1]} ${end.slice(0, 4)}`
    : `${Number(start.slice(8))} ${MON[sm - 1]} – ${Number(end.slice(8))} ${MON[em - 1]} ${end.slice(0, 4)}`
  return { start, end, title }
}

/** The anchor one period back (-1) or forward (+1). Month moves keep to the 1st, so 31 Jan → Feb works. */
export function move(view: HistoryView, anchor: string, dir: -1 | 1): string {
  const y = Number(anchor.slice(0, 4)), m = Number(anchor.slice(5, 7))
  if (view === 'year') return `${y + dir}-01-01`
  if (view === 'month') return toIso(Date.UTC(y, m - 1 + dir, 1))
  return addDays(anchor, 7 * dir)
}

/** Year layout A: 53/54 week columns × 7 rows, Monday on top. Days outside the year are null (hidden). */
export function yearCells(year: number): { cols: number; cells: (string | null)[]; monthCol: number[] } {
  const start = `${year}-01-01`, end = `${year}-12-31`
  const gs = addDays(start, -weekdayIdx(start))
  const total = Math.round((toUtc(end) - toUtc(gs)) / DAY) + 1
  const cols = Math.ceil(total / 7)
  const cells = Array.from({ length: cols * 7 }, (_, i) => { const d = addDays(gs, i); return d < start || d > end ? null : d })
  const monthCol = MON.map((_, k) => Math.floor((toUtc(`${year}-${String(k + 1).padStart(2, '0')}-01`) - toUtc(gs)) / DAY / 7))
  return { cols, cells, monthCol }
}

export function daysOf(p: Period): string[] {
  const out: string[] = []
  for (let d = p.start; d <= p.end; d = addDays(d, 1)) out.push(d)
  return out
}
