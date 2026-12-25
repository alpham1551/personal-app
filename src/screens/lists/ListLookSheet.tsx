import '../health/energy.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { saveListLook } from '../../data/settings'
import { LIST_KINDS, type ListKind } from '../../lists/kinds'
import { LIST_ICONS, NAME_MAX, type ListLooks } from '../../lists/looks'
import { norm } from '../../lists/norm'
import { Icon } from '../../ui/icons'

type Props = { kind: ListKind; looks: ListLooks; onClose: () => void }

/** 25.12: rename a list and pick its icon, like Edit on a Life energy item. What is in the list does not change. */
export function ListLookSheet({ kind, looks, onClose }: Props) {
  const [name, setName] = useState(looks.name[kind])
  const [icon, setIcon] = useState(looks.icon[kind])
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

  async function save(e: Event) {
    e.preventDefault()
    setError('')
    const n = name.trim().replace(/\s+/g, ' ')
    if (n !== looks.name[kind] && (n.length < 1 || n.length > NAME_MAX)) { setError(`Name: 1 to ${NAME_MAX} characters`); return }
    const twin = LIST_KINDS.find((k) => k !== kind && norm(looks.name[k]) === norm(n))
    if (twin) { setError(`Already there: ${looks.name[twin]}`); return }
    if (n === looks.name[kind] && icon === looks.icon[kind]) { onClose(); return }
    setBusy(true)
    try {
      await saveListLook(kind, { name: n, icon })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <div class="sheet" onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) onClose(); downOnBackdrop.current = false }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="list-look-title">
        <div class="sheet__head">
          <h2 id="list-look-title" class="sheet__title">Edit list</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="todo-form" onSubmit={save}>
          <label class="todo-form__field">Name
            <input ref={nameRef} value={name} maxLength={NAME_MAX} enterKeyHint="done" autoComplete="off"
              onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <div class="todo-form__field">Icon
            <div class="energy-icons" role="radiogroup" aria-label="Icon">
              {LIST_ICONS.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={icon === n ? 'true' : 'false'} aria-label={n}
                  class={`energy-icons__opt${icon === n ? ' is-on' : ''}`} onClick={() => setIcon(n)}>
                  <Icon name={n} size={22} color={icon === n ? '#0B0C0C' : '#FFFFFF'} />
                </button>
              ))}
            </div>
          </div>
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="todo-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
          </div>
        </form>
      </div>
    </div>
  )
}
