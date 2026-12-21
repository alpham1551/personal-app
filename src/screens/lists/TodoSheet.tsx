import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteTodo, saveTodo, type Todo, type TodoCategory } from '../../data/todos'
import { partnerId, shortNames, TODO_CATEGORIES } from '../../lists/todos'
import { loadSettings, partnerLabel, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { FRIENDS_CHANGED, listFriends, peekFriends } from '../../data/friends'
import { useSaved } from '../../data/useSaved'
import { bucharestDate } from '../../health/measure'
import { DatePicker, toIso, toParts, yearRange } from '../../ui/DatePicker'

type Props = { todo: Todo; onClose: () => void; onSaved: (t: Todo) => void; onDeleted: (id: string) => void }

/**
 * Edit one to-do: title, category, friend (20.12), date (tasks only: day / month / year) or none, delete with an inline confirm (D5).
 * Switching to the partner list with no friend chosen picks the one Partner friend; it can still be changed.
 * Switching away again takes that pick back, unless the user chose the friend.
 */
export function TodoSheet({ todo, onClose, onSaved, onDeleted }: Props) {
  const [title, setTitle] = useState(todo.title)
  const [category, setCategory] = useState<TodoCategory>(todo.category)
  const [parts, setParts] = useState(() => toParts(todo.due ?? ''))
  const [friendId, setFriendId] = useState(todo.friend_id ?? '')
  /** The friend was filled in by tapping the partner list, not chosen by the user. */
  const [autoFriend, setAutoFriend] = useState(false)
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const SHORT = shortNames(partnerLabel(settings ?? peekSettings()))
  const friends = useSaved(peekFriends, listFriends, 'friends', [FRIENDS_CHANGED]).data ?? []
  const thisYear = Number(bucharestDate(new Date()).slice(0, 4))
  const due = toIso(parts)
  const someDate = parts.d != null || parts.m != null || parts.y != null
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
    if (category === 'Task' && someDate && !due) { setError('Date: pick day, month and year, or No date'); return }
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
          <div class="todo-seg" role="group" aria-label="Category">
            {TODO_CATEGORIES.map((c) => (
              <button key={c} type="button" class={`todo-seg__btn${category === c ? ' is-on' : ''}`} aria-pressed={category === c ? 'true' : 'false'}
                onClick={() => pickCategory(c)}>{SHORT[c]}</button>
            ))}
          </div>
          <label class="todo-form__field">Friend
            <select class="dd" value={friendId} onChange={(e) => { setFriendId((e.target as HTMLSelectElement).value); setAutoFriend(false) }}>
              <option value="">No friend</option>
              {friendId && !friends.some((f) => f.id === friendId) && <option value={friendId}>(friend removed)</option>}
              {friends.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          {category === 'Task' && (
            <div class="todo-form__date">
              <div class="todo-form__field">Date
                <DatePicker label="Date" value={parts} onChange={setParts} years={yearRange(thisYear - 1, thisYear + 3)} />
              </div>
              <button type="button" class={`todo-chip${someDate ? '' : ' is-on'}`} aria-pressed={someDate ? 'false' : 'true'}
                onClick={() => setParts({ d: null, m: null, y: null })}>No date</button>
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
