import './energy.css'
import '../lists/todos.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { rowFor, saveItem } from '../../data/energyItems'
import { iconOf, ITEM_ICONS } from '../../health/checkIcons'
import type { EnergyDef } from '../../health/checks'
import { bucharestTime } from '../../health/measure'
import { addDaysIso } from '../../health/workouts'
import { Icon } from '../../ui/icons'

type Props = {
  /** The item to edit, or null to add a new one. */
  item: EnergyDef | null
  /** Bucharest yyyy-mm-dd: a new item counts from today, a removed one stops today. */
  today: string
  onClose: () => void
  onSaved: (queued: boolean, note?: string) => void
  /** Now (tests pass a fixed time). */
  now?: Date
}

const clean = (s: string) => s.trim().replace(/\s+/g, ' ')
/** The ring label used unless the user types one: the first word of the name, at most 9 letters. */
const shortOf = (name: string) => clean(name).split(' ')[0]?.slice(0, 9) ?? ''

/**
 * 20.12: add a Life energy item (+ Add under Daily checks), or edit one (long-press on the
 * phone, right-click on the laptop): name, short name for its ring, icon, time. Remove hides it from
 * today on (history keeps it). Workout ticks itself, so it can be renamed and re-timed, never removed.
 */
export function EnergyItemSheet({ item, today, onClose, onSaved, now }: Props) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [label, setLabel] = useState(item?.label ?? '')
  /** The short name follows the name until the user types one. */
  const [ownLabel, setOwnLabel] = useState(!!item)
  const [icon, setIcon] = useState(item ? iconOf(item.icon) : 'star')
  const [deadline, setDeadline] = useState(item?.deadline ?? '12:00')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  /** The backdrop closes the sheet only when the press also started on it (a text drag ending outside must not). */
  const downOnBackdrop = useRef(false)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    nameRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  async function save(removed: boolean) {
    setError('')
    const t = clean(title), l = clean(label) || shortOf(title)
    if (t.length < 1 || t.length > 40) { setError('Name: 1 to 40 characters'); return }
    if (l.length < 1 || l.length > 9) { setError('Short name: 1 to 9 characters'); return }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(deadline)) { setError('Time: pick an hour and minutes'); return }
    // Added after its time today: it starts tomorrow, so today does not count a miss for something new (review 20.12).
    const late = !item && (now ?? new Date()).getTime() > bucharestTime(today, deadline).getTime()
    const from = late ? addDaysIso(today, 1) : today
    const base: EnergyDef = item ?? { id: crypto.randomUUID(), title: t, label: l, icon, deadline, auto: false, from, until: null }
    const next: EnergyDef = { ...base, title: t, label: l, icon, deadline, until: removed ? today : base.until }
    setBusy(true)
    try {
      const r = await saveItem(rowFor(next, today))
      onSaved(r === 'queued', late ? `${t} starts tomorrow` : undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const heading = item ? 'Edit' : 'New item'
  return (
    <div class="sheet" onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) onClose(); downOnBackdrop.current = false }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="energy-item-title">
        <div class="sheet__head">
          <h2 id="energy-item-title" class="sheet__title">{heading}</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="todo-form" onSubmit={(e) => { e.preventDefault(); void save(false) }}>
          <label class="todo-form__field">Name
            <input ref={nameRef} value={title} maxLength={40} enterKeyHint="done"
              onInput={(e) => { const v = (e.target as HTMLInputElement).value; setTitle(v); if (!ownLabel) setLabel(shortOf(v)) }} />
          </label>
          <div class="energy-form__row">
            <label class="todo-form__field">Short name · on the ring
              <input value={label} maxLength={9} onInput={(e) => { setLabel((e.target as HTMLInputElement).value); setOwnLabel(true) }} />
            </label>
            <label class="todo-form__field energy-form__time">Time
              <input type="time" value={deadline} required onInput={(e) => setDeadline((e.target as HTMLInputElement).value)} />
            </label>
          </div>
          <div class="todo-form__field">Icon
            <div class="energy-icons" role="radiogroup" aria-label="Icon">
              {ITEM_ICONS.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={icon === n ? 'true' : 'false'} aria-label={n}
                  class={`energy-icons__opt${icon === n ? ' is-on' : ''}`} onClick={() => setIcon(n)}>
                  <Icon name={n} size={22} color={icon === n ? '#0B0C0C' : '#FFFFFF'} />
                </button>
              ))}
            </div>
          </div>
          {item?.auto && <p class="energy-form__note">Ticks itself when you log a workout.</p>}
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="todo-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
            {item && !item.auto && (confirm
              ? <span class="todo-form__confirm">Remove? <button type="button" class="btn-secondary" disabled={busy} onClick={() => void save(true)}>Yes</button></span>
              : <button type="button" class="btn-secondary" disabled={busy} onClick={() => setConfirm(true)}>Remove</button>)}
          </div>
        </form>
      </div>
    </div>
  )
}
