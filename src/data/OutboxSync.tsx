import { useEffect } from 'preact/hooks'
import { flushOutbox, measurementsPending } from './measurements'
import { checkinsPending, flushCheckins } from './checkins'
import { flushItems, itemsPending } from './energyItems'
import { flushHobbies, hobbiesPending } from './hobbies'
import { flushMeals, mealsPending } from './meals'
import { flushGroceries, groceriesPending } from './groceries'
import { flushTodos, todosPending } from './todos'
import { flushFriends, friendsPending } from './friends'
import { flushGroups, groupsPending } from './groups'
import { flushPrivate, privatePending } from './myPrivate'
import { cardPending, flushCard } from './myCard'
import { flushSettings, settingsPending } from './settings'
import { flushWorkouts, workoutsPending } from './workouts'
import { installSync } from './outbox'

/** Sends queued offline saves at app start (after unlock) and whenever the connection returns. Friends go before to-dos: a to-do may point at a friend made offline. */
export function OutboxSync() {
  // 20.12: Home & rent removed; its device copy and any queued save are dropped once.
  useEffect(() => { try { localStorage.removeItem('cache:home'); localStorage.removeItem('outbox:home') } catch { /* no storage */ } }, [])
  useEffect(() => installSync(
    async () => { await flushOutbox(); await flushItems(); await flushHobbies(); await flushCheckins(); await flushMeals(); await flushGroceries(); await flushFriends(); await flushGroups(); await flushTodos(); await flushPrivate(); await flushCard(); await flushWorkouts(); await flushSettings() },
    () => measurementsPending() || itemsPending() || hobbiesPending() || checkinsPending() || mealsPending() || groceriesPending() || todosPending() || friendsPending() || groupsPending() || privatePending() || cardPending() || workoutsPending() || settingsPending(),
  ), [])
  return null
}
