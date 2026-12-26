import { supabase } from './supabase'
import { createOutbox, createWriteGuard, isNetworkError, messageOf } from './outbox'

/**
 * The owner's own values (body, goals, labels, rules). They live only in the `settings` row in Supabase,
 * never in this repository. Every field is optional: unset means the app shows a neutral default.
 */
export type CityRule = { match: string; city: string }
/** What the owner calls a list, and its icon. */
export type ListLook = { name: string; icon: string }
export type Settings = {
  calorie_budget: number | null
  workouts_per_week: number | null
  height_cm: number | null
  waist_goal_cm: number | null
  waist_goal_low_cm: number | null
  /** The waist prediction: when is this reached… */
  waist_pace_cm: number | null
  /** …by this day (yyyy-mm-dd). */
  waist_pace_by: string | null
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
  /** Own name and icon per list (key = ListKind). A list that is not in it keeps its default. */
  list_looks: Record<string, ListLook> | null
}

export const EMPTY_SETTINGS: Settings = {
  calorie_budget: null, workouts_per_week: null, height_cm: null, waist_goal_cm: null, waist_goal_low_cm: null,
  waist_pace_cm: null, waist_pace_by: null,
  measure_start: null, private_suggested: null, partner_list_label: null, city_rules: null, volunteer_circle: null, list_looks: null,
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

function toLooks(v: any): Record<string, ListLook> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const out = Object.entries<any>(v).flatMap(([k, l]) => { const name = str(l?.name), icon = str(l?.icon); return name && icon ? [[k, { name, icon }] as const] : [] })
  return out.length ? Object.fromEntries(out) : null
}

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
    measure_start: isIso(r?.measure_start) ? r.measure_start : null,
    private_suggested: suggested && suggested.length ? suggested : null,
    partner_list_label: str(r?.partner_list_label),
    city_rules: rules && rules.length ? rules : null,
    volunteer_circle: str(r?.volunteer_circle),
    list_looks: toLooks(r?.list_looks),
  }
}

/** The settings as last read from the server, without saves still waiting here. */
function readCache(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
    return v && typeof v === 'object' ? toSettings(v) : EMPTY_SETTINGS
  } catch { return EMPTY_SETTINGS }
}
const remember = (s: Settings) => { try { localStorage.setItem(CACHE, JSON.stringify(s)) } catch { /* storage full */ } }
const changed = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(SETTINGS_CHANGED)) }

type LookSave = { kind: string; look: ListLook }
const guard = createWriteGuard<LookSave>()
/** One list at a time, on top of what the server has now, so another device's rename of another list stays. */
const deliverLook = (op: LookSave) => guard.track(op.kind, op, async () => {
  const { data, error } = await supabase.from('settings').select('list_looks').maybeSingle()
  if (error) throw error
  const list_looks = { ...toLooks((data as any)?.list_looks), [op.kind]: op.look }
  const saved = await supabase.from('settings').upsert({ list_looks }, { onConflict: 'user_id' })
  if (saved.error) throw saved.error
  remember({ ...readCache(), list_looks })
})
const lookOutbox = createOutbox<LookSave>('outbox:list-looks', deliverLook, isNetworkError)

export type WaistGoal = Pick<Settings, 'waist_goal_cm' | 'waist_goal_low_cm' | 'waist_pace_cm' | 'waist_pace_by'>
const goalOf = (s: WaistGoal): WaistGoal => ({ waist_goal_cm: s.waist_goal_cm, waist_goal_low_cm: s.waist_goal_low_cm, waist_pace_cm: s.waist_pace_cm, waist_pace_by: s.waist_pace_by })
const goalGuard = createWriteGuard<WaistGoal>()
const deliverGoal = (g: WaistGoal) => goalGuard.track('waist', g, async () => {
  const { error } = await supabase.from('settings').upsert(g, { onConflict: 'user_id' })
  if (error) throw error
  remember({ ...readCache(), ...g })
})
const goalOutbox = createOutbox<WaistGoal>('outbox:waist-goal', deliverGoal, isNetworkError)

/** The settings last loaded on this device, unsent list names and waist goal included; all-unset before the first load. Never null, so pure helpers can use it. */
export function peekSettings(): Settings {
  const s = { ...readCache(), ...goalOutbox.items().waist, ...goalGuard.flying()[0] }
  const waiting = [...Object.values(lookOutbox.items()), ...guard.flying()]
  return waiting.length ? { ...s, list_looks: { ...s.list_looks, ...Object.fromEntries(waiting.map((w) => [w.kind, w.look])) } } : s
}

/** The settings from the server (all-unset if no row yet); the device copy when offline. */
export async function loadSettings(): Promise<Settings> {
  const overlapped = guard.mark(), goalOverlapped = goalGuard.mark()
  try {
    const { data, error } = await supabase.from('settings').select(COLUMNS).maybeSingle()
    if (error) throw error
    const s = toSettings(data)
    // A list name saved while this answer was on its way is newer than the answer.
    if (overlapped()) s.list_looks = readCache().list_looks
    if (goalOverlapped()) Object.assign(s, goalOf(readCache()))
    const before = localStorage.getItem(CACHE)
    remember(s)
    if (before !== JSON.stringify(s)) changed()
    return peekSettings()
  } catch (e) {
    if (isNetworkError(e)) return peekSettings()
    throw new Error(messageOf(e))
  }
}

/** Saves one list's name and icon. Shown at once; queued when offline. */
export async function saveListLook(kind: string, look: ListLook): Promise<'saved' | 'queued'> {
  const op = { kind, look }
  let result: 'saved' | 'queued' = 'saved'
  try {
    await deliverLook(op)
    lookOutbox.remove(kind) // an older unsent name of this list is out of date
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    lookOutbox.put(kind, op)
    result = 'queued'
  }
  changed()
  return result
}

/** Saves the waist goal and the first target on the way. Queued when offline. */
export async function saveWaistGoal(g: WaistGoal): Promise<'saved' | 'queued'> {
  let result: 'saved' | 'queued' = 'saved'
  try {
    await deliverGoal(g)
    goalOutbox.remove('waist')
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    goalOutbox.put('waist', g)
    result = 'queued'
  }
  changed()
  return result
}
export const flushSettings = async (): Promise<number> => (await lookOutbox.flush()) + (await goalOutbox.flush())
export const settingsPending = (): boolean => lookOutbox.size() > 0 || goalOutbox.size() > 0

/** The partner list's name: the owner's label, or 'Partner'. */
export const partnerLabel = (s: Settings = peekSettings()): string => s.partner_list_label ?? DEFAULTS.partner_list_label
