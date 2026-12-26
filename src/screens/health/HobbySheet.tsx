import './energy.css'
import '../lists/todos.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { patchHobby, saveHobby, type Hobby } from '../../data/hobbies'
import { HOBBY_ICONS, iconOf } from '../../health/checkIcons'
import { IconPicker } from '../../ui/IconPicker'

type Props = {
  /** The hobby to edit, or null to add one. */
  hobby: Hobby | null
  /** Bucharest yyyy-mm-dd: a new hobby counts from today, a removed one stops today. */
  today: string
  onClose: () => void
  onSaved: (queued: boolean) => void
}

/** Add a hobby, or edit one: name and icon. Remove stops counting it from today; its history stays. */
export function HobbySheet({ hobby, today, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(hobby?.title ?? '')
  const [icon, setIcon] = useState(hobby ? iconOf(hobby.icon) : 'star')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  /** The backdrop closes the sheet only when the press also started on it. */
  const downOnBackdrop = useRef(false)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    nameRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  async function run(send: () => Promise<'saved' | 'queued'>) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      onSaved(await send() === 'queued')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }
  function save() {
    const name = title.trim().replace(/\s+/g, ' ')
    if (!name) { setError('Name the hobby'); return }
    void run(() => hobby
      ? patchHobby(hobby.id, { title: name, icon })
      : saveHobby({ id: crypto.randomUUID(), title: name, icon, added_on: today, removed_on: null, created_at: new Date().toISOString() }))
  }

  return (
    <div class="sheet" onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) onClose(); downOnBackdrop.current = false }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="hobby-title">
        <div class="sheet__head">
          <h2 id="hobby-title" class="sheet__title">{hobby ? 'Edit' : 'New hobby'}</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="todo-form" onSubmit={(e) => { e.preventDefault(); save() }}>
          <label class="todo-form__field">Name
            <input ref={nameRef} value={title} maxLength={40} enterKeyHint="done" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
          </label>
          <div class="todo-form__field">Icon
            <IconPicker icons={HOBBY_ICONS} value={icon} onChange={setIcon} />
          </div>
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="todo-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
            {hobby && (confirm
              ? <span class="todo-form__confirm">Remove? <button type="button" class="btn-secondary" disabled={busy}
                onClick={() => void run(() => patchHobby(hobby.id, { removed_on: today }))}>Yes</button></span>
              : <button type="button" class="btn-secondary" disabled={busy} onClick={() => setConfirm(true)}>Remove</button>)}
          </div>
        </form>
      </div>
    </div>
  )
}
