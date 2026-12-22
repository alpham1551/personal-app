import { useMemo, useState } from 'preact/hooks'
import { listWeeks, peekWeeks, saveWeek, type Week } from '../../data/measurements'
import { useSaved } from '../../data/useSaved'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { bodyFat, bucharestDate, currentWeek, isComplete, MEASURE_KEYS, measureStart, weekStartOf, weekStatus, type Measures } from '../../health/measure'
import { SectionLabel } from '../../ui/SectionLabel'
import { Icon } from '../../ui/icons'
import { useUndo } from '../../ui/useUndo'
import { fmtDelta, fmtValue, round1 } from './format'
import { WeekForm } from './WeekForm'
import { PaceCard } from './PaceCard'
import { WeeksTable, type TableRow } from './WeeksTable'

type Key = keyof Measures | 'body_fat'
const STATS: { key: Key; name: string; unit: string }[] = [
  { key: 'weight_kg', name: 'Weight', unit: 'kg' }, { key: 'waist_cm', name: 'Waist', unit: 'cm' },
  { key: 'body_fat', name: 'Body fat', unit: '%' }, { key: 'neck_cm', name: 'Neck', unit: 'cm' },
  { key: 'chest_cm', name: 'Chest', unit: 'cm' }, { key: 'bicep_cm', name: 'Bicep', unit: 'cm' },
  { key: 'hip_cm', name: 'Hip', unit: 'cm' }, { key: 'thigh_cm', name: 'Thigh', unit: 'cm' },
]
/** Only bicep is better when higher. */
const HIGHER_IS_BETTER: Key[] = ['bicep_cm']

const emptyMeasures = (): Measures => Object.fromEntries(MEASURE_KEYS.map((k) => [k, null])) as Measures

export function trendOf(key: Key, latest: number, prev: number): 'better' | 'worse' | 'same' {
  const d = round1(latest) - round1(prev)
  if (Math.abs(d) < 1e-9) return 'same'
  const up = d > 0
  return HIGHER_IS_BETTER.includes(key) === up ? 'better' : 'worse'
}

type Props = { now?: Date; /** open the current week's form */ log?: boolean; /** yyyy-mm: highlight that month's rows */ month?: string }

export function Measurements({ now: nowProp, log, month }: Props = {}) {
  const now = nowProp ?? new Date()
  const { data: weeks, error, set: setWeeks } = useSaved(peekWeeks, listWeeks, 'weeks')
  const { data: s0 } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const s = s0 ?? peekSettings()
  const start = measureStart(s.measure_start, weeks, now)
  const [editing, setEditing] = useState<number | null>(() => (log ? currentWeek(now, start) : null))
  const [trashError, setTrashError] = useState('')
  const [offerUndo, undoLine] = useUndo()

  const cur = currentWeek(now, start)
  const rows: TableRow[] = useMemo(() => {
    const byWeek = new Map((weeks ?? []).map((w) => [w.week, w]))
    const out: TableRow[] = []
    for (let n = cur; n >= 0; n--) {
      const w = byWeek.get(n)
      const ws = w?.week_start ?? weekStartOf(n, start)
      const m: Measures = w ? (Object.fromEntries(MEASURE_KEYS.map((k) => [k, w[k]])) as Measures) : emptyMeasures()
      out.push({ ...m, week: n, week_start: ws, body_fat: w?.body_fat ?? null, status: weekStatus(m, ws, now), current: n === cur })
    }
    return out
  }, [weeks, cur, start, now.getTime()])

  if (!weeks) return <div data-testid="measurements-view">{error ? <p class="alert" role="alert">{error}</p> : <p class="soon">Loading…</p>}</div>

  const complete = rows.filter((r) => isComplete(r))
  const latest = complete[0], prev = complete[1], first = complete[complete.length - 1]
  const withWaist = rows.filter((r) => r.waist_cm != null)
  const waistLatest = withWaist[0]?.waist_cm ?? null, waistFirst = withWaist[withWaist.length - 1]?.waist_cm ?? null
  const goal = s.waist_goal_cm, goalLow = s.waist_goal_low_cm
  const goalName = goal == null ? '' : goalLow != null && goalLow < goal ? `Waist to ${goalLow}–${goal} cm` : `Waist to ${goal} cm`

  const current = rows[0]
  const editRow = editing == null ? null : rows.find((r) => r.week === editing) ?? null

  function onSaved(week: number, ws: string, m: Measures) {
    const others = (weeks ?? []).filter((w) => w.week !== week)
    const updated: Week = { ...m, week, week_start: ws, body_fat: bodyFat(m.neck_cm, m.waist_cm, s.height_cm), updated_at: new Date().toISOString() }
    setWeeks([updated, ...others].sort((a, b) => b.week - a.week))
  }

  /**
   * Trash on a measurement week (F7) empties its values. The weeks table scrolls sideways, so a swipe
   * there would fight it: Edit and Trash live on the week's form, which a tap on the row opens.
   */
  async function emptyWeek(r: TableRow) {
    setTrashError('')
    const old = Object.fromEntries(MEASURE_KEYS.map((k) => [k, r[k]])) as Measures
    try { await saveWeek(r.week, r.week_start, emptyMeasures()) } catch (e) { setTrashError(e instanceof Error ? e.message : String(e)); return }
    onSaved(r.week, r.week_start, emptyMeasures())
    setEditing(null)
    offerUndo(`Week ${r.week} emptied`, () => {
      saveWeek(r.week, r.week_start, old).then(() => onSaved(r.week, r.week_start, old),
        (e) => setTrashError(e instanceof Error ? e.message : String(e)))
    })
  }
  const hasValues = (r: TableRow) => MEASURE_KEYS.some((k) => r[k] != null)

  return (
    <div class="measure" data-testid="measurements-view">
      {error && <p class="alert" role="alert">{error}</p>}
      {trashError && <p class="alert" role="alert">{trashError}</p>}
      {current.status === 'done'
        ? <button type="button" class="btn-secondary" onClick={() => setEditing(current.week)}>Done · week {current.week}</button>
        : <button type="button" class="btn-primary" onClick={() => setEditing(current.week)}>Log this week · due Sun 23:59</button>}

      {editRow && (
        <WeekForm key={editRow.week} week={editRow.week} weekStart={editRow.week_start}
          initial={Object.fromEntries(MEASURE_KEYS.map((k) => [k, editRow[k]])) as Measures} heightCm={s.height_cm}
          onSaved={(m) => onSaved(editRow.week, editRow.week_start, m)} />
      )}
      {editRow && hasValues(editRow) && (
        <button type="button" class="btn-secondary week-trash" onClick={() => void emptyWeek(editRow)}>
          <Icon name="trash" size={18} /> Trash: empty week {editRow.week}
        </button>
      )}

      <PaceCard weeks={weeks} settings={s} today={bucharestDate(now)} />

      <div class="measure__head">
        <SectionLabel text="All 8, last week" />
        <span class="measure__legend">blue better · yellow worse</span>
      </div>
      {latest ? (
        <div class="stats">
          {STATS.map((s) => {
            const v = latest[s.key] as number | null
            const p = prev ? (prev[s.key] as number | null) : null
            const f = first && first !== latest ? (first[s.key] as number | null) : null
            const t = v != null && p != null ? trendOf(s.key, v, p) : 'same'
            return (
              <div key={s.key} class={`stat stat--${t}`} data-testid={`stat-${s.key}`} data-trend={t}>
                <span class="stat__name">{s.name}</span>
                <span class="stat__value"><b>{fmtValue(s.key, v)}</b> {s.unit}</span>
                <span class="stat__chips">
                  {v != null && p != null && <span class="chip">{fmtDelta(v - p)} wk</span>}
                  {v != null && f != null && <span class="chip">{fmtDelta(v - f)} since start</span>}
                </span>
              </div>
            )
          })}
        </div>
      ) : <p class="soon">No complete week yet</p>}

      {goal != null && waistLatest != null && waistFirst != null && (
        <div class="goal">
          <div class="goal__row">
            <span class="goal__name">{goalName}</span>
            <span class="goal__text" data-testid="waist-goal">
              {fmtValue('waist_cm', Math.max(0, waistFirst - waistLatest))} down · {fmtValue('waist_cm', Math.max(0, waistLatest - goal))} to go
            </span>
          </div>
          <div class="goal__track">
            <div class="goal__fill" style={{ width: `${waistFirst > goal ? Math.min(100, Math.max(0, ((waistFirst - waistLatest) / (waistFirst - goal)) * 100)) : 100}%` }} />
          </div>
        </div>
      )}

      <WeeksTable rows={rows} onPick={setEditing} month={month} start={s.measure_start} />
      {undoLine}
    </div>
  )
}
