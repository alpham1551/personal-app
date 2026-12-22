import type { Settings } from '../data/settings'
import { addDaysIso } from './workouts'

const DAY_MS = 86_400_000
const num = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY_MS }
const round1 = (v: number) => Math.round(v * 10) / 10

/** Within this many cm of the line counts as on pace (a tape is not more exact than that). */
export const ON_PACE_CM = 0.5
/** The current speed is read from the readings of the last 12 weeks: at least 4 of them, over at least 4 weeks. */
export const TREND_DAYS = 84
const TREND_MIN = 4, TREND_SPAN = 28
/** An arrival further away than this is no forecast: it counts as not falling. */
const MAX_FORECAST_DAYS = 5 * 365
/** Small steps on the way: multiples of 5 cm. */
const STEP_CM = 5

export type Reading = { day: string; cm: number }
export type Pace = {
  start: Reading; latest: Reading; goal: Reading
  /** Where the line is on the day of the latest reading. */
  planned: number
  /** Latest minus planned: above 0 = behind. */
  gap: number
  status: 'reached' | 'ahead' | 'on' | 'behind' | 'over'
  /** cm a week from the latest reading to be there on time; null once the day has passed. */
  perWeek: number | null
  /** The next small step, never below the goal; null once reached. */
  step: number | null
  /** At the current speed: a day, 'flat' = not falling, null = too few readings to say. */
  arrival: string | 'flat' | null
  /** Readings to draw: from 12 weeks before the start on. */
  readings: Reading[]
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

/** The pace line and where the latest reading stands on it. Null when no milestone is set or nothing was measured. */
export function waistPace(weeks: WeekRow[], s: Pick<Settings, 'waist_pace_cm' | 'waist_pace_by' | 'waist_pace_from'>, today: string): Pace | null {
  const { waist_pace_cm: cm, waist_pace_by: by, waist_pace_from: from } = s
  if (cm == null || !by) return null
  const all = waistReadings(weeks, today)
  if (!all.length) return null
  const begin = from ?? all[0].day
  const start = all.filter((r) => r.day <= begin).pop() ?? all[0]
  const latest = all[all.length - 1]
  if (num(by) <= num(start.day)) return null
  const part = Math.min(1, (num(latest.day) - num(start.day)) / (num(by) - num(start.day)))
  const planned = round1(start.cm + (cm - start.cm) * part)
  const gap = round1(latest.cm - planned)
  const reached = latest.cm <= cm
  const daysLeft = num(by) - num(latest.day)
  const over = !reached && today > by
  const trend = waistTrend(all)
  const wait = trend == null || trend >= 0 ? Infinity : (latest.cm - cm) / -trend
  return {
    start, latest, goal: { day: by, cm }, planned, gap,
    status: reached ? 'reached' : over ? 'over' : gap > ON_PACE_CM ? 'behind' : gap < -ON_PACE_CM ? 'ahead' : 'on',
    perWeek: reached || over || daysLeft <= 0 ? null : (latest.cm - cm) / (daysLeft / 7),
    step: reached ? null : Math.max(cm, (Math.ceil(latest.cm / STEP_CM) - 1) * STEP_CM),
    arrival: reached || trend == null ? null : wait > MAX_FORECAST_DAYS ? 'flat' : addDaysIso(latest.day, Math.ceil(wait)),
    readings: all.filter((r) => num(start.day) - num(r.day) <= TREND_DAYS),
  }
}
