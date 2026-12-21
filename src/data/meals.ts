import { supabase } from './supabase'
import { createOutbox, createWriteGuard, isNetworkError, messageOf } from './outbox'
import { bucharestDate } from '../health/measure'
import { canEdit } from '../screens/calories/history'
import { DEFAULTS } from './settings'

export const MEAL_KINDS = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Junk'] as const
export type MealKind = typeof MEAL_KINDS[number]
/** `kind` from F6 on; new meals also carry the type in `name` (the database still needs a name). Old meals: kind null. */
export type Meal = { id: string; day: string; eaten_at: string; name: string; kcal: number; kind?: MealKind | null; queued?: true }
type Op = { op: 'upsert'; meal: Meal } | { op: 'delete'; id: string }

const CACHE = 'cache:meals'
const BUDGET = 'cache:budget'
const COLUMNS = 'id,day,eaten_at,name,kcal,kind'

const row = (m: Meal) => ({ id: m.id, day: m.day, eaten_at: m.eaten_at, name: m.name, kcal: m.kcal, kind: m.kind ?? null })
const opId = (o: Op) => (o.op === 'upsert' ? o.meal.id : o.id)

async function send(item: Op): Promise<void> {
  const { error } = item.op === 'upsert'
    ? await supabase.from('meal').upsert(row(item.meal), { onConflict: 'id' })
    : await supabase.from('meal').delete().eq('id', item.id)
  if (error) throw error
}

function readCache(): Record<string, Meal[]> {
  try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}') ?? {} } catch { return {} }
}
function writeCache(days: Record<string, Meal[]>) {
  try { localStorage.setItem(CACHE, JSON.stringify(days)) } catch { /* storage full */ }
}
function remember(day: string, meals: Meal[]) {
  writeCache({ ...readCache(), [day]: meals })
}

/** A save the server has accepted goes into the copy on this device (only into days already loaded here). */
function applySaved(o: Op) {
  const days = readCache()
  for (const day of Object.keys(days)) days[day] = days[day].filter((m) => m.id !== opId(o))
  if (o.op === 'upsert') days[o.meal.day]?.push(row(o.meal))
  writeCache(days)
}

const guard = createWriteGuard<Op>()

/** Sends one save; once the server has it, it is part of the saved copy. */
const deliver = (o: Op) => guard.track(opId(o), o, async () => { await send(o); applySaved(o) })

const outbox = createOutbox<Op>('outbox:meals', deliver, isNetworkError)

const toMeal = (r: any): Meal => ({ id: r.id, day: r.day, eaten_at: r.eaten_at, name: r.name, kcal: Number(r.kcal), kind: MEAL_KINDS.includes(r.kind) ? r.kind : null })

/** Adds and edits not yet on the server are shown, deletes hidden. Only queued ones are marked as not synced. */
function withQueue(day: string, meals: Meal[]): Meal[] {
  const byId = new Map(meals.map((m) => [m.id, m]))
  const apply = (o: Op, queued: boolean) => {
    if (o.op === 'upsert' && o.meal.day === day) byId.set(o.meal.id, queued ? { ...row(o.meal), queued: true } : row(o.meal))
    else byId.delete(opId(o)) // deleted, or moved to another day
  }
  for (const o of Object.values(outbox.items())) apply(o, true)
  for (const o of guard.flying()) apply(o, false)
  return [...byId.values()].sort((a, b) => a.eaten_at.localeCompare(b.eaten_at))
}

/**
 * The day's meals as this device knows them, at once and without the network. A day not loaded yet
 * starts with no meals; null only when no day was ever loaded here.
 */
export function peekMeals(day: string): Meal[] | null {
  const days = readCache()
  const saved = days[day] ?? (Object.keys(days).length ? [] : null)
  return saved && withQueue(day, saved)
}

export async function listMeals(day: string): Promise<Meal[]> {
  let meals: Meal[] | null = null
  try {
    meals = await guard.fresh(async () => {
      const { data, error } = await supabase.from('meal').select(COLUMNS).eq('day', day).order('eaten_at', { ascending: true })
      if (error) throw error
      return ((data ?? []) as any[]).map(toMeal)
    }, () => readCache()[day] !== undefined)
    if (meals) remember(day, meals)
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
  }
  return withQueue(day, meals ?? readCache()[day] ?? [])
}

async function saveOp(o: Op): Promise<'saved' | 'queued'> {
  const id = opId(o)
  const queue = () => { outbox.put(id, o); return 'queued' as const }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  try {
    await deliver(o)
  } catch (e) {
    if (isNetworkError(e)) return queue()
    throw new Error(messageOf(e))
  }
  outbox.remove(id)
  return 'saved'
}

/** 21.12: only today and the 7 days before it can be changed. */
export const LOCKED_MESSAGE = 'Locked: meals older than 7 days can\'t be changed'

export function saveMeal(m: Meal, now: Date = new Date()): Promise<'saved' | 'queued'> {
  if (!canEdit(m.day, bucharestDate(now))) return Promise.reject(new Error(LOCKED_MESSAGE))
  return saveOp({ op: 'upsert', meal: row(m) })
}

export function deleteMeal(id: string): Promise<'saved' | 'queued'> {
  return saveOp({ op: 'delete', id })
}

/** Kcal eaten per day (yyyy-mm-dd), changes not yet on the server included. */
export async function dayTotals(from: string, to: string): Promise<Record<string, number>> {
  const meals = new Map<string, { day: string; kcal: number }>()
  try {
    // No saved copy of a range: an answer a save overlapped is asked for again.
    const rows = await guard.fresh(async () => {
      const { data, error } = await supabase.from('meal').select('id,day,kcal').gte('day', from).lte('day', to)
      if (error) throw error
      return (data ?? []) as any[]
    }, () => false)
    ;(rows ?? []).forEach((r, i) => meals.set(r.id ?? `row${i}`, { day: r.day, kcal: Number(r.kcal) }))
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    for (const [d, list] of Object.entries(readCache())) if (d >= from && d <= to) for (const m of list) meals.set(m.id, m)
  }
  const apply = (o: Op) => {
    if (o.op === 'upsert' && o.meal.day >= from && o.meal.day <= to) meals.set(o.meal.id, o.meal)
    else meals.delete(opId(o))
  }
  for (const o of Object.values(outbox.items())) apply(o)
  for (const o of guard.flying()) apply(o)
  const out: Record<string, number> = {}
  for (const m of meals.values()) out[m.day] = (out[m.day] ?? 0) + m.kcal
  return out
}

/** The first day with a meal (yyyy-mm-dd); offline, the oldest day saved on this device; null when none. */
export async function firstMealDay(): Promise<string | null> {
  const local = () => Object.entries(readCache()).filter(([, list]) => list.length).map(([d]) => d).sort()[0] ?? null
  try {
    const { data, error } = await supabase.from('meal').select('day').order('day', { ascending: true }).limit(1)
    if (error) throw error
    return ((data ?? []) as any[])[0]?.day ?? local()
  } catch (e) {
    if (isNetworkError(e)) return local()
    throw new Error(messageOf(e))
  }
}

/** The last calorie budget loaded on this device; null when never loaded here. */
export function peekBudget(): number | null {
  const v = Number(localStorage.getItem(BUDGET))
  return Number.isFinite(v) && v > 0 ? v : null
}

export async function getBudget(): Promise<number> {
  try {
    const { data, error } = await supabase.from('settings').select('calorie_budget').maybeSingle()
    if (error) throw error
    const v = Number((data as any)?.calorie_budget)
    const budget = Number.isFinite(v) && v > 0 ? v : DEFAULTS.calorie_budget
    try { localStorage.setItem(BUDGET, String(budget)) } catch { /* storage full */ }
    return budget
  } catch (e) {
    if (isNetworkError(e)) return peekBudget() ?? DEFAULTS.calorie_budget
    throw new Error(messageOf(e))
  }
}

export function flushMeals(): Promise<number> {
  return outbox.flush()
}
export const mealsPending = () => outbox.size() > 0
