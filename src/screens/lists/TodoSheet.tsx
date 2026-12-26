import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteTodo, saveTodo, type Todo, type TodoCategory } from '../../data/todos'
import { addDays, partnerId, TODO_CATEGORIES } from '../../lists/todos'
import { listLooks } from '../../lists/looks'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { FRIENDS_CHANGED, listFriends, peekFriends } from '../../data/friends'
import { useSaved } from '../../data/useSaved'
import { Icon } from '../../ui/icons'
import { bucharestDate } from '../../health/measure'

/** Health-style colour per list: a round tile with a white glyph (21.12). */
const KIND_COLOR: Record<TodoCategory, string> = { Task: '#1666E0', Partner: '#E0245E', Recommendation: '#E07A0B' }

type Props = { todo: Todo; now?: Date; onClose: () => void; onSaved: (t: Todo) => void; onDeleted: (id: string) => void }

/** 21.12: four quick choices in place of the day / month / year dropdowns. */
const QUICK = [['No date', null], ['Today', 0], ['Tomorrow', 1], ['In 7 days', 7]] as const
const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const showDate = (iso: string) => SHORT_DATE.format(new Date(`${iso}T00:00:00Z`))

/**
 * Edit one to-do: title, category, friend (20.12; not on tasks since 21.12), date (tasks only: No date / Today / Tomorrow / In 7 days, 21.12), delete with an inline confirm (D5).
 * Switching to the partner list with no friend chosen picks the one Partner friend; it can still be changed.
 * Switching away again takes that pick back, unless the user chose the friend.
 */
export function TodoSheet({ todo, now, onClose, onSaved, onDeleted }: Props) {
  const [title, setTitle] = useState(todo.title)
  const [category, setCategory] = useState<TodoCategory>(todo.category)
  const [due, setDue] = useState<string | null>(todo.due ?? null)
  const [friendId, setFriendId] = useState(todo.friend_id ?? '')
  /** The friend was filled in by tapping the partner list, not chosen by the user. */
  const [autoFriend, setAutoFriend] = useState(false)
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const { name: SHORT, icon } = listLooks(settings ?? peekSettings())
  const friends = useSaved(peekFriends, listFriends, 'friends', [FRIENDS_CHANGED]).data ?? []
  const today = bucharestDate(now ?? new Date())
  const quick = QUICK.map(([name, n]) => ({ name, iso: n == null ? null : addDays(today, n) }))
  /** A date saved earlier that is none of the four: kept and shown as its own chip, so it is never lost. */
  const other = todo.due && !quick.some((q) => q.iso === todo.due) ? todo.due : null
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)
  const pickCategory = (c: TodoCategory) => {
    setCategory(c)
    if (c === 'Partner' && !friendId) {
      const id = partnerId(peekFriends() ?? friends)
      if (id) { setFriendId(id); setAutoFriend(true) }
    } else if (c !== 'Partner' && autoFriend) { setFriendId(''); setAutoFriend(false) }
  }

  useEffect(() => {
    titleRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function onSave(e: Event) {
    e.preventDefault()
    setError('')
    const t = title.trim().replace(/\s+/g, ' ')
    if (t.length < 1 || t.length > 200) { setError('Title: 1 to 200 characters'); return }
    const next: Todo = { ...todo, title: t, category, due: category === 'Task' && due ? due : null, friend_id: friendId || null }
    delete next.queued
    setBusy(true)
    try {
      await saveTodo(next)
      onSaved(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  async function onDelete() {
    setError('')
    setBusy(true)
    try {
      await deleteTodo(todo.id)
      onDeleted(todo.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="todo-sheet-title">
        <div class="sheet__head">
          <h2 id="todo-sheet-title" class="sheet__title">Edit</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="todo-form" onSubmit={onSave}>
          <label class="todo-form__field">Title
            <input ref={titleRef} value={title} maxLength={200} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
          </label>
          {/* 21.12: the list is an icon only, the same three as the add drop-down. */}
          <div class="todo-kinds" role="group" aria-label="Category">
            {TODO_CATEGORIES.map((c) => (
              <button key={c} type="button" class={`todo-kind${category === c ? ' is-on' : ''}`} style={{ '--kind': KIND_COLOR[c] }}
                aria-label={SHORT[c]} title={SHORT[c]} aria-pressed={category === c ? 'true' : 'false'}
                onClick={() => pickCategory(c)}><Icon name={icon[c]} size={22} /></button>
            ))}
          </div>
          {/* 21.12: tasks have no Friend field; a friend linked earlier (birthdays, special dates) stays saved. */}
          {category !== 'Task' && <label class="todo-form__field">Friend
            <select class="dd" value={friendId} onChange={(e) => { setFriendId((e.target as HTMLSelectElement).value); setAutoFriend(false) }}>
              <option value="">No friend</option>
              {friendId && !friends.some((f) => f.id === friendId) && <option value={friendId}>(friend removed)</option>}
              {friends.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>}
          {category === 'Task' && (
            <div class="todo-form__date">
              <span class="todo-form__label" id="todo-date-label">Date</span>
              <div class="todo-form__quick" role="group" aria-labelledby="todo-date-label">
                {quick.map((q) => (
                  <button key={q.name} type="button" class={`todo-chip${due === q.iso ? ' is-on' : ''}`} aria-pressed={due === q.iso ? 'true' : 'false'}
                    title={q.iso ? showDate(q.iso) : undefined} onClick={() => setDue(q.iso)}>{q.name}</button>
                ))}
                {other && (
                  <button type="button" class={`todo-chip${due === other ? ' is-on' : ''}`} aria-pressed={due === other ? 'true' : 'false'}
                    onClick={() => setDue(other)}>{showDate(other)}</button>
                )}
              </div>
            </div>
          )}
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="todo-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
            {confirm
              ? <span class="todo-form__confirm">Delete? <button type="button" class="btn-secondary" disabled={busy} onClick={onDelete}>Yes</button></span>
              : <button type="button" class="btn-secondary" disabled={busy} onClick={() => setConfirm(true)}>Delete</button>}
          </div>
        </form>
      </div>
    </div>
  )
}
