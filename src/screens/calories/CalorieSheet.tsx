import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteMeal, firstMealDay, getBudget, listMeals, peekBudget, peekMeals, saveMeal, type Meal } from '../../data/meals'
import { useSaved } from '../../data/useSaved'
import { DEFAULTS } from '../../data/settings'
import { kcal, hhmm, MEALS_CHANGED } from './format'
import { bucharestDate } from '../../health/measure'
import { MealForm } from './MealForm'
import { SwipeRow } from '../../ui/SwipeRow'
import { useUndo } from '../../ui/useUndo'
import { longDate } from '../../ui/HistoryGrid'
import { CalorieHistory } from './CalorieHistory'
import { canEdit } from './history'

type Props = { day: string; open: boolean; onClose: () => void; now?: Date; focusForm?: boolean }

export function CalorieSheet(props: Props) {
  return props.open ? <OpenSheet {...props} /> : null
}

/** "Sat 19 Dec" for a day other than today. */
const shortDate = (d: string) => longDate(d).replace(/ \d{4}$/, '')

/**
 * The day's meals and the budget open from the saved copy; the history follows from the server.
 * 21.12: opens with the cursor in Kcal; History = Week / Month / Year; a tapped day shows its meals,
 * editable for today and the 7 days before it, read-only before that.
 */
function OpenSheet({ day, onClose, now: nowProp, focusForm = true }: Props) {
  const now = nowProp ?? new Date()
  const today = bucharestDate(now)
  const mealsS = useSaved(() => peekMeals(day), () => listMeals(day), day, [MEALS_CHANGED])
  const budgetS = useSaved(peekBudget, getBudget, 'budget')
  const [first, setFirst] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const pickedDay = sel && sel !== day ? sel : null
  const pickedS = useSaved(() => (pickedDay ? peekMeals(pickedDay) : []), () => (pickedDay ? listMeals(pickedDay) : Promise.resolve([])), pickedDay ?? '-', [MEALS_CHANGED])
  const [formDay, setFormDay] = useState(day)
  const [focusKey, setFocusKey] = useState(0)
  const [editing, setEditing] = useState<Meal | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const formRef = useRef<HTMLDivElement>(null)
  const [trashError, setTrashError] = useState('')
  const [offerUndo, undoLine] = useUndo()
  const changed = () => window.dispatchEvent(new Event(MEALS_CHANGED))
  const fail = (e: unknown) => setTrashError(e instanceof Error ? e.message : String(e))
  const toForm = () => formRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })

  /** Swipe → Trash (F7): deleted at once; Undo saves it back with the same id. */
  async function trash(m: Meal) {
    setTrashError('')
    if (editing?.id === m.id) setEditing(null)
    try { await deleteMeal(m.id); changed() } catch (e) { fail(e); return }
    offerUndo(`${m.kind ?? m.name} deleted`, () => {
      const { queued: _q, ...back } = m
      saveMeal(back).then(changed, fail)
    })
  }

  useEffect(() => {
    let live = true
    firstMealDay().then((d) => { if (live) setFirst(d) }, () => {})
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { live = false; document.removeEventListener('keydown', onKey) }
  }, [])

  const meals = mealsS.data
  const budget = budgetS.data ?? DEFAULTS.calorie_budget
  const error = mealsS.error || budgetS.error || pickedS.error || trashError
  const eaten = (meals ?? []).reduce((a, m) => a + m.kcal, 0)
  const dayOpen = canEdit(day, today)
  const label = (d: string) => (d === today ? 'Today' : `${d.slice(8, 10)}.${d.slice(5, 7)}`)

  const rows = (list: Meal[], editable: boolean) => list.map((m) => {
    const inner = (
      <>
        <span class="meal-row__text">
          <span class="meal-row__name">{m.kind ?? m.name}</span>
          <span class="meal-row__when">{hhmm(new Date(m.eaten_at))}{m.queued ? ' · not synced yet' : ''}</span>
        </span>
        <span class="meal-row__kcal">{kcal(m.kcal)}</span>
      </>
    )
    if (!editable) return <div key={m.id} class="meal-row is-locked">{inner}</div>
    const edit = () => { setEditing(m); toForm() }
    return (
      <SwipeRow key={m.id} label={`${m.kind ?? m.name} ${hhmm(new Date(m.eaten_at))}`} onEdit={edit} onTrash={() => void trash(m)}>
        <button type="button" class={`meal-row${editing?.id === m.id ? ' is-editing' : ''}`} onClick={edit}>{inner}</button>
      </SwipeRow>
    )
  })

  const picked = pickedS.data
  const pickedEaten = (picked ?? []).reduce((a, m) => a + m.kcal, 0)
  const pickedOpen = !!pickedDay && canEdit(pickedDay, today)

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="cal-sheet-title">
        <div class="sheet__head">
          <h2 id="cal-sheet-title" class="sheet__title">Calories</h2>
          <button ref={closeRef} type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div ref={formRef} class="cal-sheet__form">
          {dayOpen || editing ? (
            <MealForm day={editing?.day ?? formDay} now={now} editing={editing} focus={focusForm} focusKey={focusKey}
              dayNote={formDay !== today ? { label: shortDate(formDay), onToday: () => { setFormDay(today); setFocusKey((k) => k + 1) } } : null}
              onDone={() => setEditing(null)} />
          ) : (
            <p class="cal-locked" data-testid="cal-locked">Locked · meals older than 7 days can't be changed</p>
          )}
        </div>
        {error && <p class="alert" role="alert">{error}</p>}
        <span class="sheet__sub">{label(day)} · {kcal(eaten)} of {kcal(budget)}</span>
        <div class="meal-list">
          {meals == null ? <p class="soon">Loading…</p> : meals.length === 0 ? <p class="soon">No meals yet today</p> : rows(meals, dayOpen)}
        </div>
        <span class="sheet__sub">History</span>
        <CalorieHistory today={today} budget={budget} first={first ?? today} todayKcal={day === today ? eaten : pickedDay === today && picked ? pickedEaten : undefined}
          selected={sel} onSelect={setSel} />
        {pickedDay && (
          <div class="hist__day cal-day" data-testid="cal-day">
            <div class="cal-day__head">
              <b>{longDate(pickedDay)}</b>
              <span class={pickedEaten > budget ? 'is-over' : ''}>{kcal(pickedEaten)} of {kcal(budget)} kcal</span>
            </div>
            <div class="meal-list">
              {picked == null ? <p class="soon">Loading…</p> : picked.length === 0 ? <p class="soon">No meals logged</p> : rows(picked, pickedOpen)}
            </div>
            {pickedOpen ? (
              <button type="button" class="btn-secondary cal-day__add" onClick={() => { setEditing(null); setFormDay(pickedDay); setFocusKey((k) => k + 1); toForm() }}>
                + Add a meal on {shortDate(pickedDay)}
              </button>
            ) : <p class="cal-locked">Locked · older than 7 days</p>}
          </div>
        )}
      </div>
      {undoLine}
    </div>
  )
}
