import { useState } from 'preact/hooks'
import { deleteTodo, listTodos } from '../../data/todos'
import { daysBetween, longDay } from '../../lists/todos'
import {
  inDays, isSpecialDateTodo, MONTHS, newKey, nextSpecialDate, SPECIAL_AHEAD, type Friend, type SpecialDate,
} from '../../friends/friends'
import { DatePicker, yearRange, type Parts } from '../../ui/DatePicker'
import { Icon } from '../../ui/icons'
import { EditSheet } from './EditSheet'

/** "12 May" or "12 May 2025" (day, month, year). */
export const specialText = (sd: Pick<SpecialDate, 'day' | 'month' | 'year'>): string =>
  [sd.day, MONTHS[sd.month - 1], sd.year].filter(Boolean).join(' ')

/** The open to-dos made for one special date (its key sits right after the 'da7' tag). */
const openTodosOf = async (friendId: string, key: string) =>
  (await listTodos().catch(() => [])).filter((t) => t.friend_id === friendId && isSpecialDateTodo(t) && t.id.slice(27, 31) === key && !t.done)

type Props = { f: Friend; today: string; onSave: (list: SpecialDate[]) => void }

/**
 * Yearly dates (anniversaries, name days…), soonest first (20.12). 7 days away or less: highlighted like
 * the birthday card. A moved or removed date drops its open to-do (a ticked one stays) and gets a fresh one.
 */
export function SpecialDates({ f, today, onSave }: Props) {
  const [open, setOpen] = useState<SpecialDate | 'new' | null>(null)
  const rows = f.special_dates
    .map((sd) => { const on = nextSpecialDate(sd, today); return { sd, on, n: daysBetween(today, on) } })
    .sort((a, b) => a.n - b.n)

  return (
    <section class="fr-sec" aria-label="Special dates">
      <h2 class="fr-sec__title">Special dates</h2>
      {rows.map(({ sd, on, n }) => n <= SPECIAL_AHEAD ? (
        <button key={sd.key} type="button" class="fr-card fr-card--bday fr-tap" onClick={() => setOpen(sd)}>
          <span class="fr-card__kicker"><Icon name="heart" size={16} /> {sd.label} {inDays(n)}</span>
          <span class="fr-card__big">{longDay(on)}</span>
        </button>
      ) : (
        <button key={sd.key} type="button" class="fr-drow fr-tap" onClick={() => setOpen(sd)}>
          <Icon name="heart" size={18} color="#9BA3AF" />
          <span class="fr-drow__text">{[sd.label, specialText(sd), inDays(n)].join(' · ')}</span>
        </button>
      ))}
      <button type="button" class="fr-add" onClick={() => setOpen('new')}>+ Add a date</button>
      {open && <SpecialDateSheet f={f} sd={open === 'new' ? null : open} today={today} onSave={onSave} onClose={() => setOpen(null)} />}
    </section>
  )
}

function SpecialDateSheet({ f, sd, today, onSave, onClose }: { f: Friend; sd: SpecialDate | null; today: string; onSave: Props['onSave']; onClose: () => void }) {
  const thisYear = Number(today.slice(0, 4))
  const [label, setLabel] = useState(sd?.label ?? '')
  const [when, setWhen] = useState<Parts>({ d: sd?.day ?? null, m: sd?.month ?? null, y: sd?.year ?? null })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)

  /** Removes the date's open to-do first (it has the old day), then saves the list. */
  async function commit(list: SpecialDate[], stale: string | null) {
    setBusy(true)
    try {
      if (stale) for (const t of await openTodosOf(f.id, stale)) await deleteTodo(t.id)
      onSave(list)
      onClose()
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); setBusy(false) }
  }

  function onSubmit(e: Event) {
    e.preventDefault()
    const name = label.trim().replace(/\s+/g, ' ')
    if (name.length < 1 || name.length > 80) { setError('Name: 1 to 80 characters'); return }
    if (when.d == null || when.m == null) { setError('Pick day and month (the year can stay empty)'); return }
    if (!sd) {
      let key = newKey(4)
      while (f.special_dates.some((x) => x.key === key)) key = newKey(4)
      void commit([...f.special_dates, { key, label: name, day: when.d, month: when.m, year: when.y, task_year: null }], null)
      return
    }
    const moved = when.d !== sd.day || when.m !== sd.month
    const next: SpecialDate = { ...sd, label: name, day: when.d, month: when.m, year: when.y, task_year: moved ? null : sd.task_year }
    void commit(f.special_dates.map((x) => (x.key === sd.key ? next : x)), moved ? sd.key : null)
  }

  return (
    <EditSheet id="fr-date-title" title={sd ? 'Edit date' : 'Add a date'} onClose={onClose}>
      <form class="meal-form" onSubmit={onSubmit}>
        <label class="meal-form__field">Name<input value={label} maxLength={80} placeholder="Anniversary, name day…"
          onInput={(e) => setLabel((e.target as HTMLInputElement).value)} /></label>
        <div class="meal-form__field">Date (year optional)
          <DatePicker label="Date" value={when} onChange={setWhen} years={yearRange(1940, thisYear + 10)} yearOptional />
        </div>
        {error && <p class="alert" role="alert">{error}</p>}
        <div class="meal-form__actions">
          <button type="submit" class="btn-primary" disabled={busy}>Save</button>
          {/* Remove asks once more (D5, review 20.12): it also removes the date's open to-do. */}
          {sd && (confirm
            ? <span class="fr-confirm">Remove? <button type="button" class="btn-secondary" disabled={busy}
                onClick={() => void commit(f.special_dates.filter((x) => x.key !== sd.key), sd.key)}>Yes</button></span>
            : <button type="button" class="btn-secondary" disabled={busy} onClick={() => setConfirm(true)}>Remove</button>)}
        </div>
      </form>
    </EditSheet>
  )
}
