import { useMemo, useState } from 'preact/hooks'
import { listWeeks, peekWeeks, saveWeek, type Week } from '../../data/measurements'
import { useSaved } from '../../data/useSaved'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { bodyFat, bucharestDate, currentWeek, MEASURE_KEYS, measureStart, weekStartOf, weekStatus, type Measures } from '../../health/measure'
import { Icon } from '../../ui/icons'
import { useUndo } from '../../ui/useUndo'
import { fmtValue } from './format'
import { GoalForm } from './GoalForm'
import { WeekForm } from './WeekForm'
import { PaceCard } from './PaceCard'
import { TopCards } from './TopCards'
import { isLogged, rangeOf, WeeksTimeline, type WeekRow } from './WeeksTimeline'

const emptyMeasures = (): Measures => Object.fromEntries(MEASURE_KEYS.map((k) => [k, null])) as Measures

type Props = { now?: Date; /** open the current week's form */ log?: boolean; /** yyyy-mm: highlight that month's rows */ month?: string }

export function Measurements({ now: nowProp, log, month }: Props = {}) {
  const now = nowProp ?? new Date()
  const { data: weeks, error, set: setWeeks } = useSaved(peekWeeks, listWeeks, 'weeks')
  const { data: s0 } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const s = s0 ?? peekSettings()
  const start = measureStart(s.measure_start, weeks, now)
  const [editing, setEditing] = useState<number | null>(() => (log ? currentWeek(now, start) : null))
  /** 26.12: the log button closes the form too; it is only hidden, so numbers typed so far stay. */
  const [closed, setClosed] = useState(false)
  /** 26.12: a week tapped in the timeline is edited right there; the log button's form stays at the top. */
  const [inList, setInList] = useState(false)
  const [weekNote, setWeekNote] = useState<{ week: number; text: string } | null>(null)
  const [editGoal, setEditGoal] = useState(false)
  const [goalNote, setGoalNote] = useState('')
  const [trashError, setTrashError] = useState('')
  const [offerUndo, undoLine] = useUndo()

  const cur = currentWeek(now, start)
  const rows: WeekRow[] = useMemo(() => {
    const byWeek = new Map((weeks ?? []).map((w) => [w.week, w]))
    const out: WeekRow[] = []
    for (let n = cur; n >= 0; n--) {
      const w = byWeek.get(n)
      const ws = w?.week_start ?? weekStartOf(n, start)
      const m: Measures = w ? (Object.fromEntries(MEASURE_KEYS.map((k) => [k, w[k]])) as Measures) : emptyMeasures()
      out.push({ ...m, week: n, week_start: ws, body_fat: w?.body_fat ?? null, status: weekStatus(m, ws, now), current: n === cur })
    }
    return out
  }, [weeks, cur, start, now.getTime()])

  if (!weeks) return <div data-testid="measurements-view">{error ? <p class="alert" role="alert">{error}</p> : <p class="soon">Loading…</p>}</div>

  const withWaist = rows.filter((r) => r.waist_cm != null)
  const waistLatest = withWaist[0]?.waist_cm ?? null, waistFirst = withWaist[withWaist.length - 1]?.waist_cm ?? null
  const goal = s.waist_goal_cm, goalLow = s.waist_goal_low_cm
  const goalName = goal == null ? '' : goalLow != null && goalLow < goal ? `Waist to ${goalLow}–${goal} cm` : `Waist to ${goal} cm`

  const current = rows[0]
  const pick = (week: number, list: boolean) => { setEditing(week); setClosed(false); setInList(list); setWeekNote(null) }
  const logOpen = editing === current.week && !inList && !closed
  const onLog = () => { if (logOpen) setClosed(true); else pick(current.week, false) }
  /** A tap on the week that is open closes it. */
  const onPick = (week: number) => { if (inList && editing === week) setEditing(null); else pick(week, true) }
  const editRow = editing == null ? null : rows.find((r) => r.week === editing) ?? null

  function onSaved(week: number, ws: string, m: Measures) {
    const others = (weeks ?? []).filter((w) => w.week !== week)
    const updated: Week = { ...m, week, week_start: ws, body_fat: bodyFat(m.neck_cm, m.waist_cm, s.height_cm), updated_at: new Date().toISOString() }
    setWeeks([updated, ...others].sort((a, b) => b.week - a.week))
  }

  /**
   * Trash on a measurement week (F7) empties its values. Edit and Trash live on the week's form, which a
   * tap on the week opens.
   */
  async function emptyWeek(r: WeekRow) {
    setTrashError(''); setWeekNote(null)
    const old = Object.fromEntries(MEASURE_KEYS.map((k) => [k, r[k]])) as Measures
    try { await saveWeek(r.week, r.week_start, emptyMeasures()) } catch (e) { setTrashError(e instanceof Error ? e.message : String(e)); return }
    onSaved(r.week, r.week_start, emptyMeasures())
    setEditing(null)
    offerUndo(`${rangeOf(r)} emptied`, () => {
      saveWeek(r.week, r.week_start, old).then(() => onSaved(r.week, r.week_start, old),
        (e) => setTrashError(e instanceof Error ? e.message : String(e)))
    })
  }

  const form = editRow && (
    <div class="measure__form" hidden={closed}>
      <WeekForm key={editRow.week} week={editRow.week} range={rangeOf(editRow, true)} weekStart={editRow.week_start}
        initial={Object.fromEntries(MEASURE_KEYS.map((k) => [k, editRow[k]])) as Measures} heightCm={s.height_cm}
        onSaved={(m, r) => {
          onSaved(editRow.week, editRow.week_start, m)
          // In the list the card shows the new values, so the form is done.
          if (inList) { setEditing(null); setWeekNote({ week: editRow.week, text: r === 'saved' ? 'Saved' : 'Saved offline · will sync' }) }
        }} />
      {inList && <button type="button" class="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>}
      {isLogged(editRow) && (
        <button type="button" class="btn-secondary week-trash" onClick={() => void emptyWeek(editRow)}>
          <Icon name="trash" size={18} /> Trash: empty this week
        </button>
      )}
    </div>
  )

  return (
    <div class="measure" data-testid="measurements-view">
      {error && <p class="alert" role="alert">{error}</p>}
      {trashError && <p class="alert" role="alert">{trashError}</p>}
      {current.status === 'done'
        ? <button type="button" class="btn-secondary" aria-expanded={logOpen} onClick={onLog}>{logOpen ? 'Close' : 'Done'} · week {current.week}</button>
        : <button type="button" class={logOpen ? 'btn-secondary' : 'btn-primary'} aria-expanded={logOpen} onClick={onLog}>{logOpen ? `Close · week ${current.week}` : 'Log this week · due Sun 23:59'}</button>}

      {!inList && form}

      <TopCards rows={rows} settings={s} today={bucharestDate(now)} />

      <PaceCard weeks={weeks} settings={s} today={bucharestDate(now)} />

      {editGoal ? (
        <div class="goal">
          <span class="goal__name">Waist goal</span>
          <GoalForm settings={s} year={now.getFullYear()} onDone={(r) => {
            setEditGoal(false)
            setGoalNote(r === 'saved' ? 'Goal saved' : r === 'queued' ? 'Goal saved offline · will sync' : '')
          }} />
        </div>
      ) : goal == null || waistLatest == null || waistFirst == null ? (
        <button type="button" class="btn-secondary" onClick={() => { setGoalNote(''); setEditGoal(true) }}>{goal == null ? '+ Waist goal' : `Edit goal · ${goalName}`}</button>
      ) : (
        <div class="goal">
          <div class="goal__row">
            <button type="button" class="goal__edit" aria-label={`${goalName}, edit goal`} onClick={() => { setGoalNote(''); setEditGoal(true) }}>
              <span class="goal__name">{goalName}</span><Icon name="edit" size={18} />
            </button>
            <span class="goal__text" data-testid="waist-goal">
              {fmtValue('waist_cm', Math.max(0, waistFirst - waistLatest))} down · {fmtValue('waist_cm', Math.max(0, waistLatest - goal))} to go
            </span>
          </div>
          <div class="goal__track">
            <div class="goal__fill" style={{ width: `${waistFirst > goal ? Math.min(100, Math.max(0, ((waistFirst - waistLatest) / (waistFirst - goal)) * 100)) : 100}%` }} />
          </div>
        </div>
      )}

      {goalNote && <p class="week-form__status" role="status">{goalNote}</p>}

      <WeeksTimeline rows={rows} onPick={onPick} editing={inList ? editing : null} form={form} note={weekNote} month={month} />
      {undoLine}
    </div>
  )
}
