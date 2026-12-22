import { useEffect, useRef, useState } from 'preact/hooks'
import { useNow } from '../../ui/useNow'
import { getDay, peekDay, setCheck } from '../../data/checkins'
import { loadGroceries, peekGroceries, runAutoAdd } from '../../data/groceries'
import { listTodos, peekTodos, type Todo as ListTodo } from '../../data/todos'
import { runBirthdays } from '../../data/friends'
import { isBirthdayTodo, isSpecialDateTodo } from '../../friends/friends'
import { useSaved } from '../../data/useSaved'
import { listWorkouts, peekWorkouts, WORKOUTS_CHANGED } from '../../data/workouts'
import { weekState, weekTarget, workoutDays } from '../../health/workouts'
import { loadSettings, partnerLabel, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { LISTS_CHANGED } from '../../lists/events'
import type { Item } from '../../lists/groceries'
import { LIST_ICON, LIST_KINDS, LIST_TAB, type ListKind } from '../../lists/kinds'
import { leftPerList, listsSummary } from '../../lists/summary'
import { daysBetween, longDay, shortDay, shortNames, withDeadline } from '../../lists/todos'
import { listWeeks, peekWeeks, type Week } from '../../data/measurements'
import { energyDay, type CheckId } from '../../health/checks'
import { bucharestDate, currentWeek, MEASURE_KEYS, measureStart, type Measures } from '../../health/measure'
import { measurementsCard, todos, type Todo } from '../../today/firstThing'
import { Icon } from '../../ui/icons'
import { iconOf } from '../../health/checkIcons'
import { ENERGY_ITEMS_CHANGED, listItems, peekItems } from '../../data/energyItems'
import { Ring } from '../../ui/Ring'
import { SectionLabel } from '../../ui/SectionLabel'
import { CalorieCard, useCalories } from '../calories/CalorieCard'
import { CalorieSheet } from '../calories/CalorieSheet'
import { hhmm } from '../calories/format'

const UNDO_MS = 5000
/** A second tap this soon would land on the row that moved up into the ticked one's place. */
const DOUBLE_TAP_MS = 300

function dueText(t: Todo): string {
  if (t.late) return 'late'
  return t.due ? `by ${hhmm(t.due)}` : ''
}

type ListsData = { items: Item[]; todos: ListTodo[] }

/** "2d late", "Today", "Tue 22" within a week, "Fri 22 Jan" after it, with the year from about a year on. */
function deadlineChip(t: ListTodo, today: string): string {
  const n = daysBetween(today, t.due!)
  if (n < 0) return `${-n}d late`
  if (n === 0) return 'Today'
  return n < 7 ? shortDay(t.due!) : n < 330 ? longDay(t.due!).replace(/ \d{4}$/, '') : longDay(t.due!)
}

const measuresOf = (w: Week | undefined): Measures =>
  Object.fromEntries(MEASURE_KEYS.map((k) => [k, w ? w[k] : null])) as Measures

/** Today's Calories ring: meals a day (20.12). */
const MEALS_TARGET = 3

export function Today({ now: nowProp }: { now?: Date } = {}) {
  const now = useNow(nowProp)
  const today = bucharestDate(now)
  const [calOpen, setCalOpen] = useState(false)
  const dayS = useSaved(() => peekDay(today), () => getDay(today), today)
  const weeksS = useSaved(peekWeeks, listWeeks, today)
  const cal = useCalories(today)
  const workS = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED])
  // Life energy items (20.12): never waited for; the device copy or the built-in 7 shows at once.
  const itemsS = useSaved(peekItems, listItems, today, [ENERGY_ITEMS_CHANGED])
  const { data: s0 } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const s = s0 ?? peekSettings()
  const target = weekTarget(s)
  const autoAdded = useRef('')
  const listsS = useSaved<ListsData>(
    () => {
      const g = peekGroceries(), todos = peekTodos()
      return g && todos ? { items: g.items, todos } : null
    },
    async () => {
      // D4: the weekly grocery auto-add also runs from Today, once a day, before the lists load.
      if (autoAdded.current !== today) await runAutoAdd(now).then(() => { autoAdded.current = today }, () => 0)
      await runBirthdays(today, now) // 20.12: birthdays 7 days ahead become tasks (never throws)
      const [g, todos] = await Promise.all([loadGroceries(now), listTodos()])
      return { items: g.items, todos }
    },
    today, [LISTS_CHANGED],
  )

  const [undo, setUndo] = useState<{ check: CheckId; title: string } | null>(null)
  const [tickError, setTickError] = useState('')
  const undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const lastTick = useRef(0)
  useEffect(() => () => clearTimeout(undoTimer.current), [])

  async function saveTick(check: CheckId, done: boolean) {
    setTickError('')
    dayS.set((d) => d && { ...d, [check]: done })
    try {
      await setCheck(today, check, done)
    } catch (e) {
      dayS.set((d) => d && { ...d, [check]: !done })
      setUndo((u) => (u?.check === check ? null : u))
      setTickError(e instanceof Error ? e.message : String(e))
    }
  }
  function tick(check: CheckId, title: string) {
    const at = Date.now()
    if (at - lastTick.current < DOUBLE_TAP_MS) return
    lastTick.current = at
    clearTimeout(undoTimer.current)
    setUndo({ check, title })
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS)
    void saveTick(check, true)
  }
  function undoTick() {
    if (!undo) return
    clearTimeout(undoTimer.current)
    setUndo(null)
    void saveTick(undo.check, false)
  }

  const day = dayS.data, weeks = weeksS.data, calData = cal.data, lists = listsS.data
  const err = tickError || dayS.error || weeksS.error || cal.error
  const listsError = listsS.error

  let body = null
  // Workouts decide the Workout check (2-day rule). Today never waits for them: none known yet = none.
  const workouts = workS.data ?? []
  if (day && weeks && calData) {
    const cur = currentWeek(now, measureStart(s.measure_start, weeks, now))
    const curM = measuresOf(weeks.find((w) => w.week === cur))
    const filled = MEASURE_KEYS.filter((k) => curM[k] != null).length
    const wdays = workoutDays(workouts)
    const items = itemsS.data ?? peekItems()
    const [first, ...then] = todos({ day, dayIso: today, now, workoutDays: wdays, items })
    const energy = energyDay(day, today, now, wdays, items).share
    const ls = lists && listsSummary(lists.items, lists.todos)
    const wk = weekState(workouts, today, target)
    const left = lists && leftPerList(lists.items, lists.todos)
    const names: Record<ListKind, string> = { ...shortNames(partnerLabel(s)), Groceries: 'Groceries' }
    const deadlines = lists ? withDeadline(lists.todos) : []
    const meas = measurementsCard(curM, now)
    // A hand check gets a tick box; Workout gets an arrow (it is ticked by logging a workout).
    const end = (t: Todo) => t.check
      ? (
        <button type="button" class="tick" aria-label={`Mark ${t.title} done`} onClick={() => tick(t.check!, t.title)}>
          <span class="tick__box" />
        </button>
      )
      : <span class="go" aria-hidden="true"><Icon name="right" size={22} /></span>
    body = (
      <>
        {/* F2 (20.12): rings in this order, left to right. */}
        <div class="today__rings">
          <Ring share={energy} size={64} icon="energy" label="Life energy" sub={`${Math.round(energy * 100)}% done`} href="#/health/energy" />
          <Ring share={wk.count / target} size={64} icon="dumbbell" label="Workouts" sub={`${wk.count} of ${target}`} href="#/health/workouts" />
          {/* 20.12: meals logged today out of 3. More than 3 keeps counting; the ring stays full. */}
          <Ring share={Math.min(1, calData.meals / MEALS_TARGET)} size={64} icon="food" label="Calories" sub={`${calData.meals} of ${MEALS_TARGET}`} href="#/health/calories" />
          {/* The slot is there from the start (empty, … while the lists load), so the row does not shift.
              20.12: fills as items are ticked off, full only at 0 left. */}
          <Ring share={ls ? ls.share : 0} size={64} icon="lists" label="Lists" sub={ls ? `${ls.left} left` : '…'} href="#/lists" />
          <Ring share={filled / 7} size={64} icon="ruler" label="Measurements" sub={`${filled} of 7`} href="#/health/measurements" />
        </div>
        {!first ? (
          <div class="first-thing first-thing--done" data-testid="first-thing">
            <span class="first-thing__title">All done for now</span>
          </div>
        ) : (
          // key: a new next item is a new card, so it plays its enter motion (visual only).
          <div key={`${first.kind}:${first.title}`} class={`first-thing${first.late ? ' first-thing--late' : ''}`} data-testid="first-thing">
            <a class="first-thing__link" href={first.href}>
              <span class="icon-box"><Icon name={iconOf(first.icon)} size={20} /></span>
              <span class="first-thing__text">
                <span class="first-thing__title">{first.title}</span>
                <span class="first-thing__due">{dueText(first)}</span>
              </span>
            </a>
            {end(first)}
          </div>
        )}
        {then.length > 0 && (
          <>
            <SectionLabel text="Then" />
            <div class="then" data-testid="then-list">
              {then.map((t) => (
                <div key={t.kind} class={`then__row${t.late ? ' then__row--late' : ''}`}>
                  <a class="then__link" href={t.href}>
                    <span class="icon-box"><Icon name={iconOf(t.icon)} size={20} /></span>
                    <span class="then__title">{t.title}</span>
                    <span class="then__due">{dueText(t)}</span>
                  </a>
                  {end(t)}
                </div>
              ))}
            </div>
          </>
        )}
        {listsError && <p class="alert" role="alert">{listsError}</p>}
        {/* 21.12: how many are left in each list; a tap opens that list. */}
        <SectionLabel text="Lists" />
        <div class="list-counts" data-testid="list-counts">
          {LIST_KINDS.map((k) => (
            <a key={k} class="list-counts__item" href={`#/lists/${LIST_TAB[k]}`} aria-label={left ? `${names[k]}: ${left[k]} left` : names[k]}>
              <Icon name={LIST_ICON[k]} size={20} />
              <b>{left ? left[k] : '…'}</b>
            </a>
          ))}
        </div>
        {deadlines.length > 0 && (
          <>
            <SectionLabel text="Deadlines" />
            <div class="next7" data-testid="deadlines">
              {deadlines.map((t) => (
                // 21.12: every task with a deadline is a yellow card, red once late. Birthdays get a cake, special dates a heart (20.12).
                <a key={t.id} class={`next7__row next7__row--${t.due! < today ? 'late' : 'soon'}`} href={`#/lists/todos?item=${t.id}`}>
                  <span class="icon-box"><Icon name={isBirthdayTodo(t) ? 'cake' : isSpecialDateTodo(t) ? 'heart' : 'lists'} size={20} /></span>
                  <span class="next7__title">{t.title}</span>
                  <span class="next7__due">{deadlineChip(t, today)}</span>
                </a>
              ))}
            </div>
          </>
        )}
        {meas && (
          <a class={`meas-card meas-card--${meas}`} href="#/health/measurements" data-testid="meas-card" data-tone={meas}>
            <span class="icon-box"><Icon name="ruler" size={20} /></span>
            <span class="first-thing__text">
              <span class="first-thing__title">Log measurements</span>
              <span class="first-thing__due">{filled} of 7 · due Sun 23:59</span>
            </span>
            <span class="go" aria-hidden="true"><Icon name="right" size={22} color={meas === 'warn' ? '#0B0C0C' : '#FFFFFF'} /></span>
          </a>
        )}
        {/* 22.12: calories are docked right above the bottom bar, as on Health; everything else starts at the top. */}
        <div class="cal-dock"><CalorieCard day={today} cal={calData} onOpen={() => setCalOpen(true)} /></div>
      </>
    )
  }

  return (
    <main class="screen today">
      <h1 class="screen__title">Today<span class="screen__cursor">_</span></h1>
      {err && <p class="alert" role="alert">{err}</p>}
      {body ?? (!err && <p class="soon">Loading…</p>)}
      {undo && (
        <p class="today__undo" role="status">{undo.title} done · <button type="button" class="today__undo-btn" onClick={undoTick}>Undo</button></p>
      )}
      <CalorieSheet day={today} open={calOpen} onClose={() => setCalOpen(false)} />
    </main>
  )
}
