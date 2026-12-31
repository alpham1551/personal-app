import './energy.css'
import '../lists/todos.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { rowFor, saveItem } from '../../data/energyItems'
import { iconOf, ITEM_ICONS } from '../../health/checkIcons'
import type { EnergyDef } from '../../health/checks'
import { bucharestTime } from '../../health/measure'
import { addDaysIso } from '../../health/workouts'
import { IconPicker } from '../../ui/IconPicker'

type Props = {
  /** The item to edit, or null to add a new one. */
  item: EnergyDef | null
  /** Bucharest yyyy-mm-dd: a new item counts from today, a removed one stops today. */
  today: string
  /** The item is ticked today: a change that keeps the past starts tomorrow, so today's tick stays with the old name. */
  doneToday?: boolean
  onClose: () => void
  onSaved: (queued: boolean, note?: string) => void
  /** Now (tests pass a fixed time). */
  now?: Date
}

const clean = (s: string) => s.trim().replace(/\s+/g, ' ')
/** The short name still stored with each item (no screen shows it since 26.12): the first word of the name, at most 9 letters. */
const shortOf = (name: string) => clean(name).split(' ')[0]?.slice(0, 9) ?? ''

/**
 * 20.12: add a Life energy item (+ Add under Daily checks), or edit one (tap the row since 31.12, or
 * long-press / right-click): name, icon, time. Remove hides it from today on (history keeps it).
 * 31.12: a new name asks about the past days. "Past days too" renames the item everywhere; "From today on" ends the old
 * item and starts a new one, so past days keep the old name and its ticks. A new icon or time never shows on past days: no question.
 * Workout and Hobbies tick themselves; Workout can be renamed and re-timed, never removed.
 */
export function EnergyItemSheet({ item, today, doneToday = false, onClose, onSaved, now }: Props) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [icon, setIcon] = useState(item ? iconOf(item.icon) : 'star')
  const [deadline, setDeadline] = useState(item?.deadline ?? '12:00')
  const [confirm, setConfirm] = useState(false)
  /** The question about past days is open. */
  const [askPast, setAskPast] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** One id for the item that replaces this one, so a second try after an error never makes two. */
  const newId = useRef(crypto.randomUUID())
  const nameRef = useRef<HTMLInputElement>(null)
  /** The backdrop closes the sheet only when the press also started on it (a text drag ending outside must not). */
  const downOnBackdrop = useRef(false)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    nameRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.({ preventScroll: true }) }
  }, [])

  /** The item counted on days before today, so a new name could change them. Automatic items cannot be split: they tick themselves. */
  const hasPast = !!item && !item.auto && (!item.from || item.from < today)
  const splitFrom = doneToday ? addDaysIso(today, 1) : today

  const problem = () => {
    const t = clean(title)
    if (t.length < 1 || t.length > 40) return 'Name: 1 to 40 characters'
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(deadline) ? '' : 'Time: pick an hour and minutes'
  }

  function submit() {
    const p = problem()
    setError(p)
    if (p) return
    if (hasPast && clean(title) !== item.title) { nameRef.current?.blur(); setConfirm(false); setAskPast(true) } else void save(false)
  }

  /** Past days stay as they are: the old item ends, a new one starts. The new one is saved first, so an error never loses the item. */
  async function replace(old: EnergyDef) {
    const t = clean(title)
    setError(''); setBusy(true)
    try {
      const a = await saveItem(rowFor({ id: newId.current, title: t, label: shortOf(t), icon, deadline, auto: false, from: splitFrom, until: null }, today))
      const b = await saveItem(rowFor({ ...old, until: splitFrom }, today))
      onSaved(a === 'queued' || b === 'queued', doneToday ? `${old.title} is done today · ${t} starts tomorrow` : undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  async function save(removed: boolean) {
    const p = problem()
    setError(p)
    if (p) return
    const t = clean(title), l = item?.label || shortOf(title)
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
        <form class="todo-form" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <label class="todo-form__field">Name
            <input ref={nameRef} value={title} maxLength={40} enterKeyHint="done"
              onInput={(e) => { setTitle((e.target as HTMLInputElement).value); setAskPast(false) }} />
          </label>
          <div class="energy-form__row">
            <label class="todo-form__field energy-form__time">Time
              <input type="time" value={deadline} required onInput={(e) => setDeadline((e.target as HTMLInputElement).value)} />
            </label>
          </div>
          <div class="todo-form__field">Icon
            <IconPicker icons={ITEM_ICONS} value={icon} onChange={setIcon} />
          </div>
          {item?.auto && <p class="energy-form__note">{item.auto === 'hobbies' ? 'Ticks itself from the Hobbies tab.' : 'Ticks itself when you log a workout.'}</p>}
          {error && <p class="alert" role="alert">{error}</p>}
          {askPast && item ? (
            <div class="energy-form__past" role="group" aria-labelledby="energy-past-q">
              <p id="energy-past-q" class="energy-form__q">Change past days too?</p>
              <p class="energy-form__note">If not, they keep “{item.title}”.</p>
              <div class="todo-form__actions">
                <button type="button" class="btn-primary" disabled={busy} onClick={() => void replace(item)}>{doneToday ? 'From tomorrow' : 'From today'}</button>
                <button type="button" class="btn-secondary" disabled={busy} onClick={() => void save(false)}>Past too</button>
              </div>
            </div>
          ) : <div class="todo-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
            {item && item.auto !== 'workout' && (confirm
              ? <span class="todo-form__confirm">Remove? <button type="button" class="btn-secondary" disabled={busy} onClick={() => void save(true)}>Yes</button></span>
              : <button type="button" class="btn-secondary" disabled={busy} onClick={() => setConfirm(true)}>Remove</button>)}
          </div>}
        </form>
      </div>
    </div>
  )
}
