import './lists.css'
import { useEffect, useState } from 'preact/hooks'
import { clearGroceryRefusals, groceryRefusals } from '../../data/groceries'
import { clearTodoRefusals, todoRefusals } from '../../data/todos'
import { kindOfTab } from '../../lists/kinds'
import { LISTS_CHANGED } from '../../lists/events'
import { TodoHero, Todos, type TodoSummary } from './Todos'

/** Saves the server refused (they will not be retried), word for word. */
const readRefusals = () => [...groceryRefusals(), ...todoRefusals()]

const NO_TODOS: TodoSummary = { left: 0, late: 0, loading: true }

type Props = { tab?: string; params?: Record<string, string> }

/**
 * 21.12: one screen, no To-dos / Groceries tabs: Tasks, Partner, Recommendations and Groceries are
 * 4 buttons on it. The hero always shows the to-dos. `tab` comes from the route: partner,
 * recommendations and groceries open that list; todos (or none) opens Tasks.
 */
export function Lists({ tab: routeTab, params = {} }: Props = {}) {
  const [todoHero, setTodoHero] = useState<TodoSummary | null>(null)
  const [refused, setRefused] = useState<string[]>(readRefusals)
  useEffect(() => {
    const reread = () => setRefused(readRefusals())
    window.addEventListener(LISTS_CHANGED, reread)
    return () => window.removeEventListener(LISTS_CHANGED, reread)
  }, [])
  const dismiss = () => {
    clearGroceryRefusals()
    clearTodoRefusals()
    setRefused(readRefusals())
  }
  return (
    <main class="screen lists">
      <div class="lists__head">
        <h1 class="screen__title">Lists<span class="screen__cursor">_</span></h1>
      </div>
      <div class="lists__hero">
        <TodoHero {...(todoHero ?? NO_TODOS)} />
      </div>
      {refused.length > 0 && (
        <div class="alert lists__refused" role="alert">
          <p class="lists__refused-head">Not saved:</p>
          <ul class="lists__refused-list">{refused.map((m, i) => <li key={i}>{m}</li>)}</ul>
          <button type="button" class="btn-secondary" onClick={dismiss}>Dismiss</button>
        </div>
      )}
      <section class="lists__panel">
        <Todos params={params} onHero={setTodoHero} initial={kindOfTab(routeTab)} />
      </section>
    </main>
  )
}
