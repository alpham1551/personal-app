export type Measures = {
  weight_kg: number | null
  neck_cm: number | null
  chest_cm: number | null
  bicep_cm: number | null
  waist_cm: number | null
  hip_cm: number | null
  thigh_cm: number | null
}

export const MEASURE_KEYS = ['weight_kg', 'neck_cm', 'chest_cm', 'bicep_cm', 'waist_cm', 'hip_cm', 'thigh_cm'] as const

/** How many of the 7 values this week has. */
export function filledThisWeek(weeks: (Measures & { week: number; week_start: string })[], start: string | null, now: Date): number {
  const cur = currentWeek(now, measureStart(start, weeks, now))
  const w = weeks.find((x) => x.week === cur)
  return w ? MEASURE_KEYS.filter((k) => w[k] != null).length : 0
}

/** US Navy body fat (metric, men). Null when an input or the height is missing, or waist <= neck. */
export function bodyFat(neck: number | null, waist: number | null, heightCm: number | null): number | null {
  if (neck == null || waist == null || !(waist > neck)) return null
  if (heightCm == null || !Number.isFinite(heightCm) || heightCm <= 0) return null
  const v = 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(heightCm)) - 450
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null
}

const offsetFmt = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Bucharest', timeZoneName: 'shortOffset' })

/** Minutes east of UTC in Bucharest at the given instant. */
function bucharestOffsetMin(at: Date): number {
  const name = offsetFmt.formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name)
  if (!m) return 0
  const mins = Number(m[2]) * 60 + Number(m[3] ?? 0)
  return m[1] === '-' ? -mins : mins
}

/** The instant when Bucharest wall clocks show y-mo-d h:mi:s (month 1-based; days may overflow). */
function bucharestWall(y: number, mo: number, d: number, h: number, mi: number, s = 0): Date {
  const wallAsUtc = Date.UTC(y, mo - 1, d, h, mi, s)
  return new Date(wallAsUtc - bucharestOffsetMin(new Date(wallAsUtc)) * 60_000)
}

/** The instant of hh:mm Bucharest wall clock on dayIso (yyyy-mm-dd). */
export function bucharestTime(dayIso: string, hhmm: string): Date {
  const [y, mo, d] = dayIso.split('-').map(Number)
  const [h, mi] = hhmm.split(':').map(Number)
  return bucharestWall(y, mo, d, h, mi)
}

/** Sunday 23:59:59 Europe/Bucharest at the end of the week that starts on weekStart (yyyy-mm-dd). */
export function weekDue(weekStart: string): Date {
  const [y, mo, d] = weekStart.split('-').map(Number)
  return bucharestWall(y, mo, d + 6, 23, 59, 59)
}

export function isComplete(m: Measures): boolean {
  return MEASURE_KEYS.every((k) => m[k] != null)
}

export function weekStatus(m: Measures, weekStart: string, now: Date): 'done' | 'due' | 'late' {
  if (isComplete(m)) return 'done'
  return now.getTime() <= weekDue(weekStart).getTime() ? 'due' : 'late'
}

const DAY = 86_400_000
const isoToUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const utcToIso = (t: number) => new Date(t).toISOString().slice(0, 10)
/** Week 1 starts 6 days after week 0 (`start`, yyyy-mm-dd); every later week 7 days after the one before. */
const week1Of = (start: string) => utcToIso(isoToUtc(start) + 6 * DAY)

/** Row date of week n: week 0 = `start`, week 1 = start + 6 days, then every 7 days. */
export function weekStartOf(n: number, start: string): string {
  return n === 0 ? start : utcToIso(isoToUtc(week1Of(start)) + (n - 1) * 7 * DAY)
}

const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Today's date in Bucharest, yyyy-mm-dd. */
export function bucharestDate(now: Date): string {
  return dateFmt.format(now)
}

/** The week whose 7 days (in Bucharest) contain `now`, counted from week 0 = `start`. */
export function currentWeek(now: Date, start: string): number {
  const d = bucharestDate(now)
  const w1 = week1Of(start)
  if (d < w1) return 0
  return Math.floor((isoToUtc(d) - isoToUtc(w1)) / (7 * DAY)) + 1
}

/**
 * The start of week 0: the saved setting; else worked back from the lowest stored week;
 * else the Monday of the current week.
 */
export function measureStart(setting: string | null, weeks: { week: number; week_start: string }[] | null | undefined, now: Date): string {
  if (setting) return setting
  const first = (weeks ?? []).filter((w) => w.week >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(w.week_start)).sort((a, b) => a.week - b.week)[0]
  if (first) return first.week === 0 ? first.week_start : utcToIso(isoToUtc(first.week_start) - (6 + (first.week - 1) * 7) * DAY)
  const today = bucharestDate(now)
  const wd = (new Date(isoToUtc(today)).getUTCDay() + 6) % 7 // Monday = 0
  return utcToIso(isoToUtc(today) - wd * DAY)
}
