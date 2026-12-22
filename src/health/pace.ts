import type { Settings } from '../data/settings'
import { addDaysIso } from './workouts'

const DAY_MS = 86_400_000
const num = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY_MS }

/** The recent speed is read from the readings of the last 12 weeks: at least 4 of them, over at least 4 weeks. */
export const TREND_DAYS = 84
const TREND_MIN = 4, TREND_SPAN = 28
/** A date further away than this is no prediction: it counts as not falling. */
const MAX_FORECAST_DAYS = 5 * 365
/** Small steps on the way: multiples of 5 cm. */
const STEP_CM = 5

export type Reading = { day: string; cm: number }
export type Pace = {
  /** Every reading, oldest first. */
  readings: Reading[]
  first: Reading; latest: Reading; goal: Reading
  /** Average change in cm a week from the first reading to the latest; null with less than 4 weeks between them. */
  average: number | null
  /** The day the goal is hit at that average: a day, 'flat' = not falling, null = too early to say, or reached. */
  hit: string | 'flat' | null
  /** Change in cm a week over the last 12 weeks; null = too few readings. */
  recent: number | null
  status: 'reached' | 'onTime' | 'late' | 'flat' | 'early'
  /** Days between the predicted day and the target day (above 0 = later than the target). */
  daysLate: number | null
  /** cm a week needed from the latest reading to be there on the target day; null once it has passed. */
  needed: number | null
  /** The next small step, never below the goal; null once reached. */
  step: number | null
}

type WeekRow = { week_start: string; waist_cm: number | null }

/** A week's reading counts on its Sunday (the day it is due), or today while the week is running. */
export function waistReadings(weeks: WeekRow[], today: string): Reading[] {
  return weeks.filter((w) => w.waist_cm != null && w.week_start <= today)
    .map((w) => { const sun = addDaysIso(w.week_start, 6); return { day: sun < today ? sun : today, cm: w.waist_cm! } })
    .sort((a, b) => a.day.localeCompare(b.day))
}

/** Change in cm a day (least squares) over the last 12 weeks of readings; null when there are too few. */
export function waistTrend(readings: Reading[]): number | null {
  const last = readings[readings.length - 1]
  if (!last) return null
  const r = readings.filter((x) => num(last.day) - num(x.day) <= TREND_DAYS)
  if (r.length < TREND_MIN || num(last.day) - num(r[0].day) < TREND_SPAN) return null
  const xs = r.map((x) => num(x.day)), mx = xs.reduce((a, b) => a + b, 0) / r.length, my = r.reduce((a, b) => a + b.cm, 0) / r.length
  return r.reduce((a, x, i) => a + (xs[i] - mx) * (x.cm - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0)
}

/** The whole waist history and the day the goal is hit at the average speed so far. Null without a goal or a reading. */
export function waistPace(weeks: WeekRow[], s: Pick<Settings, 'waist_pace_cm' | 'waist_pace_by'>, today: string): Pace | null {
  const { waist_pace_cm: cm, waist_pace_by: by } = s
  if (cm == null || !by) return null
  const readings = waistReadings(weeks, today)
  if (!readings.length) return null
  const first = readings[0], latest = readings[readings.length - 1]
  const span = num(latest.day) - num(first.day)
  const perDay = span >= TREND_SPAN ? (latest.cm - first.cm) / span : null
  const reached = latest.cm <= cm
  const wait = perDay == null || perDay >= 0 ? Infinity : (latest.cm - cm) / -perDay
  const hit = reached || perDay == null ? null : wait > MAX_FORECAST_DAYS ? 'flat' : addDaysIso(latest.day, Math.ceil(wait))
  const daysLate = hit && hit !== 'flat' ? num(hit) - num(by) : null
  const left = num(by) - num(latest.day)
  const trend = waistTrend(readings)
  return {
    readings, first, latest, goal: { day: by, cm },
    average: perDay == null ? null : perDay * 7,
    hit, daysLate,
    recent: trend == null ? null : trend * 7,
    status: reached ? 'reached' : hit == null ? 'early' : daysLate == null ? 'flat' : daysLate > 0 ? 'late' : 'onTime',
    needed: reached || left <= 0 || today > by ? null : (latest.cm - cm) / (left / 7),
    step: reached ? null : Math.max(cm, (Math.ceil(latest.cm / STEP_CM) - 1) * STEP_CM),
  }
}
