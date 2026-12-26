import { supabase } from './supabase'
import { createOutbox, createWriteGuard, installSync, isNetworkError, messageOf } from './outbox'
import { bodyFat, MEASURE_KEYS, type Measures } from '../health/measure'
import { loadSettings, peekSettings } from './settings'

export type Week = Measures & { week: number; week_start: string; body_fat: number | null; updated_at: string; queued?: true }

type Row = Measures & { week: number; week_start: string }

const OUTBOX = 'outbox:measurements'
const CACHE = 'cache:measurements'
const COLUMNS = ['week', 'week_start', ...MEASURE_KEYS, 'body_fat', 'updated_at'].join(',')

const guard = createWriteGuard<Row>()

/** Sends one week; once the server has it, it is part of the saved copy. */
const deliver = (row: Row) => guard.track(String(row.week), row, async () => { await send(row); applySaved(row) })

const outbox = createOutbox<Row>(OUTBOX, deliver, isNetworkError)
const readOutbox = () => outbox.items()

const toNum = (v: unknown): number | null => (v == null || v === '' ? null : Number(v))

const fatOf = (q: Row, heightCm: number | null) => bodyFat(q.neck_cm, q.waist_cm, heightCm)

let settingsTried = false
/** The height for body fat: the device copy of settings; when unset there, one load from the server per session. */
async function heightForSave(): Promise<number | null> {
  const h = peekSettings().height_cm
  if (h != null || settingsTried) return h
  settingsTried = true
  try { return (await loadSettings()).height_cm } catch { return null }
}

/** Sends one row with its body fat (left out without a height). Resolves on success; rejects with the server's error (or a network error). */
async function send(row: Row): Promise<void> {
  const height = await heightForSave()
  // Height unknown on this device (e.g. offline before settings loaded): leave the stored body fat as it is.
  const payload = height == null ? row : { ...row, body_fat: fatOf(row, height) }
  const { error } = await supabase.from('measurement_week').upsert(payload, { onConflict: 'user_id,week' })
  if (error) throw error
}

function readCache(): Week[] | null {
  try { const v = JSON.parse(localStorage.getItem(CACHE) ?? 'null'); return Array.isArray(v) ? v : null } catch { return null }
}

function writeCache(rows: Week[]) {
  try { localStorage.setItem(CACHE, JSON.stringify(rows)) } catch { /* storage full: the live list still works */ }
}

/** A week as this device computes it, before (or instead of) the server's own row. */
const local = (q: Row, updated_at: string): Week => ({ ...q, body_fat: fatOf(q, peekSettings().height_cm), updated_at })

/** A week the server has accepted goes into the copy on this device, if there is one. */
function applySaved(row: Row) {
  const cached = readCache()
  if (cached) writeCache([local(row, new Date().toISOString()), ...cached.filter((w) => w.week !== row.week)])
}

/** Edits not yet on the server win over what the server or the cache says. Only queued ones are marked as not synced. */
function withQueue(rows: Week[]): Week[] {
  const byWeek = new Map(rows.map((r) => [r.week, r]))
  const put = (q: Row, queued: boolean) => {
    const w = local(q, byWeek.get(q.week)?.updated_at ?? '')
    byWeek.set(q.week, queued ? { ...w, queued: true } : w)
  }
  for (const q of Object.values(readOutbox())) put(q, true)
  for (const q of guard.flying()) put(q, false)
  return [...byWeek.values()].sort((a, b) => b.week - a.week)
}

/** The weeks as this device knows them, at once and without the network. Null when never loaded here. */
export function peekWeeks(): Week[] | null {
  const cached = readCache()
  return cached && withQueue(cached)
}

/** Newest first. Offline it falls back to the last loaded list; queued edits are always shown on top. */
export async function listWeeks(): Promise<Week[]> {
  let rows: Week[] | null
  try {
    rows = await guard.fresh(async () => {
      const { data, error } = await supabase.from('measurement_week').select(COLUMNS).order('week', { ascending: false })
      if (error) throw error
      return ((data ?? []) as any[]).map((r) => {
        const w: any = { week: r.week, week_start: r.week_start, body_fat: toNum(r.body_fat), updated_at: r.updated_at }
        for (const k of MEASURE_KEYS) w[k] = toNum(r[k])
        return w as Week
      })
    }, () => readCache() !== null)
  } catch (failure) {
    const cached = isNetworkError(failure) ? readCache() : null
    if (!cached) throw new Error(messageOf(failure))
    return withQueue(cached)
  }
  if (rows) writeCache(rows)
  return withQueue(rows ?? readCache() ?? [])
}

/** Fired on window after a week is saved, so the Health circles repaint. */
export const WEEKS_CHANGED = 'weeks:changed'

export async function saveWeek(week: number, week_start: string, m: Measures): Promise<'saved' | 'queued'> {
  const result = await sendWeek(week, week_start, m)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(WEEKS_CHANGED))
  return result
}

async function sendWeek(week: number, week_start: string, m: Measures): Promise<'saved' | 'queued'> {
  const row: Row = { week, week_start, ...m }
  const queue = () => { outbox.put(String(week), row); return 'queued' as const }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  try {
    await deliver(row)
  } catch (e) {
    if (isNetworkError(e)) return queue()
    throw new Error(messageOf(e))
  }
  // A fresh save supersedes any older queued edit of the same week.
  outbox.remove(String(week))
  return 'saved'
}

export function flushOutbox(): Promise<number> {
  return outbox.flush()
}

/**
 * Flushes now, on every `online` event and whenever the app comes back to the front.
 * While anything is still queued after a flush, it tries again every 30 s. Returns a stop function.
 */
export const measurementsPending = () => outbox.size() > 0

export function installOutboxSync(): () => void {
  return installSync(flushOutbox, () => outbox.size() > 0)
}

/**
 * On sign-out, drop the offline copies (weeks, check-ins, meals) from this device. Unsent edits stay queued
 * (dropping them would lose data); they are sent after the next sign-in.
 */
export function installCacheGuard(): void {
  supabase.auth.onAuthStateChange((event) => {
    if (event !== 'SIGNED_OUT') return
    // Every offline copy (weeks, check-ins, meals) goes; unsent edits stay queued.
    for (const key of Object.keys(localStorage)) if (key.startsWith('cache:')) localStorage.removeItem(key)
  })
}
