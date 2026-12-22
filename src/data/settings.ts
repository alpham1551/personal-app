import { supabase } from './supabase'
import { isNetworkError, messageOf } from './outbox'

/**
 * The owner's own values (body, goals, labels, rules). They live only in the `settings` row in Supabase,
 * never in this repository. Every field is optional: unset means the app shows a neutral default.
 */
export type CityRule = { match: string; city: string }
export type Settings = {
  calorie_budget: number | null
  workouts_per_week: number | null
  height_cm: number | null
  waist_goal_cm: number | null
  waist_goal_low_cm: number | null
  /** The pace line: reach this waist… */
  waist_pace_cm: number | null
  /** …by this day (yyyy-mm-dd)… */
  waist_pace_by: string | null
  /** …counted from the reading on or before this day. */
  waist_pace_from: string | null
  /** yyyy-mm-dd: the start of measurement week 0. */
  measure_start: string | null
  /** Labels offered on Private info when nothing is saved yet. */
  private_suggested: string[] | null
  /** What the partner to-do list is called (stored category stays 'Partner'). */
  partner_list_label: string | null
  /** A friend with no city gets `city` when circle or "know from" matches `match` (a whole word, case ignored). */
  city_rules: CityRule[] | null
  /** Friends mentioned as volunteers sit in this circle (the database trigger applies it too). */
  volunteer_circle: string | null
}

export const EMPTY_SETTINGS: Settings = {
  calorie_budget: null, workouts_per_week: null, height_cm: null, waist_goal_cm: null, waist_goal_low_cm: null,
  waist_pace_cm: null, waist_pace_by: null, waist_pace_from: null,
  measure_start: null, private_suggested: null, partner_list_label: null, city_rules: null, volunteer_circle: null,
}

/** Neutral values used while a setting is unset. */
export const DEFAULTS = { calorie_budget: 2000, workouts_per_week: 3, partner_list_label: 'Partner' } as const

/** Fired on window after settings load, so screens repaint. */
export const SETTINGS_CHANGED = 'settings:changed'

const CACHE = 'cache:settings'
const COLUMNS = Object.keys(EMPTY_SETTINGS).join(',')

const num = (v: unknown): number | null => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : null }
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const isIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function toSettings(r: any): Settings {
  const rules = Array.isArray(r?.city_rules)
    ? r.city_rules.filter((x: any) => str(x?.match) && str(x?.city)).map((x: any) => ({ match: str(x.match)!, city: str(x.city)! }))
    : null
  const suggested = Array.isArray(r?.private_suggested) ? r.private_suggested.map(str).filter(Boolean) as string[] : null
  return {
    calorie_budget: num(r?.calorie_budget),
    workouts_per_week: num(r?.workouts_per_week),
    height_cm: num(r?.height_cm),
    waist_goal_cm: num(r?.waist_goal_cm),
    waist_goal_low_cm: num(r?.waist_goal_low_cm),
    waist_pace_cm: num(r?.waist_pace_cm),
    waist_pace_by: isIso(r?.waist_pace_by) ? r.waist_pace_by : null,
    waist_pace_from: isIso(r?.waist_pace_from) ? r.waist_pace_from : null,
    measure_start: isIso(r?.measure_start) ? r.measure_start : null,
    private_suggested: suggested && suggested.length ? suggested : null,
    partner_list_label: str(r?.partner_list_label),
    city_rules: rules && rules.length ? rules : null,
    volunteer_circle: str(r?.volunteer_circle),
  }
}

/** The settings last loaded on this device; all-unset before the first load. Never null, so pure helpers can use it. */
export function peekSettings(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
    return v && typeof v === 'object' ? toSettings(v) : EMPTY_SETTINGS
  } catch { return EMPTY_SETTINGS }
}

/** The settings from the server (all-unset if no row yet); the device copy when offline. */
export async function loadSettings(): Promise<Settings> {
  try {
    const { data, error } = await supabase.from('settings').select(COLUMNS).maybeSingle()
    if (error) throw error
    const s = data ? toSettings(data) : EMPTY_SETTINGS
    const before = localStorage.getItem(CACHE)
    const now = JSON.stringify(s)
    try { localStorage.setItem(CACHE, now) } catch { /* storage full */ }
    if (before !== now && typeof window !== 'undefined') window.dispatchEvent(new Event(SETTINGS_CHANGED))
    return s
  } catch (e) {
    if (isNetworkError(e)) return peekSettings()
    throw new Error(messageOf(e))
  }
}

/** The partner list's name: the owner's label, or 'Partner'. */
export const partnerLabel = (s: Settings = peekSettings()): string => s.partner_list_label ?? DEFAULTS.partner_list_label
