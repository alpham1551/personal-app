import { budgetOn, getBudget, listMeals, peekBudget, peekMeals, type Meal } from '../../data/meals'
import { useSaved } from '../../data/useSaved'
import { Icon } from '../../ui/icons'
import { kcal, MEALS_CHANGED } from './format'

export function calorieView(eaten: number, budget: number) {
  const over = Math.max(0, eaten - budget)
  return {
    left: Math.max(0, budget - eaten),
    over,
    share: budget > 0 ? Math.min(1, eaten / budget) : 1,
    state: over > 0 ? 'over' as const : 'ok' as const,
  }
}

/** `meals` = how many meals were logged that day (20.12: the Today ring counts meals, not kcal). */
export type Calories = { eaten: number; budget: number; meals: number }
const total = (meals: Meal[], budget: number): Calories => ({ eaten: meals.reduce((a, m) => a + m.kcal, 0), budget, meals: meals.length })

/** Kcal eaten today and the budget: the saved copy at once, reloaded whenever a meal or the target changes. */
export function useCalories(day: string): { data: Calories | null; error: string } {
  const { data, error } = useSaved(
    () => {
      const meals = peekMeals(day), budget = peekBudget()
      return meals && budget != null ? total(meals, budgetOn(budget, day)) : null
    },
    () => Promise.all([listMeals(day), getBudget()]).then(([meals, budget]) => total(meals, budgetOn(budget, day))),
    day, [MEALS_CHANGED],
  )
  return { data, error }
}

type CardProps = { day: string; onOpen: () => void; /** already loaded by the screen: the card asks for nothing itself */ cal?: Calories | null }

export function CalorieCard({ day, onOpen, cal }: CardProps) {
  return cal === undefined ? <OwnCard day={day} onOpen={onOpen} /> : <CardView data={cal} error="" onOpen={onOpen} />
}

function OwnCard({ day, onOpen }: { day: string; onOpen: () => void }) {
  return <CardView {...useCalories(day)} onOpen={onOpen} />
}

function CardView({ data, error, onOpen }: { data: Calories | null; error: string; onOpen: () => void }) {
  if (error && !data) return <p class="alert" role="alert">{error}</p>
  const v = data ? calorieView(data.eaten, data.budget) : null
  return (
    <>
      {error && <p class="alert" role="alert">{error}</p>}
      <button type="button" class={`cal-card${v?.state === 'over' ? ' cal-card--over' : ''}`} data-testid="calorie-card"
        data-state={v?.state ?? 'loading'} onClick={onOpen} aria-label={v ? undefined : 'Calories, loading'}>
        <span class="cal-card__row">
          <span class="icon-box"><Icon name="food" size={20} /></span>
          <span class="cal-card__main">
            {v && v.state === 'over' ? (
              <>
                <span class="cal-card__kicker">Calories today</span>
                <span class="cal-card__big">Over by {kcal(v.over)} kcal</span>
              </>
            ) : (
              <>
                <span class="cal-card__kicker">Calories left today</span>
                <span class="cal-card__line"><b class="cal-card__num">{v ? kcal(v.left) : '–'}</b> of {data ? kcal(data.budget) : '–'} kcal</span>
              </>
            )}
          </span>
        </span>
        <span class="cal-card__track"><span class="cal-card__fill" style={{ width: `${v ? Math.round(v.share * 100) : 0}%` }} /></span>
        <span class="cal-card__foot">{data ? `${kcal(data.eaten)} eaten` : ' '}</span>
      </button>
    </>
  )
}
