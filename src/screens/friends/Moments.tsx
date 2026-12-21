import { useState } from 'preact/hooks'
import { newKey, type Moment } from '../../friends/friends'
import { DatePicker, toIso, toParts, yearRange, type Parts } from '../../ui/DatePicker'
import { dayMonthYear, EditSheet } from './EditSheet'

/** Times spent together, newest first (20.12). */
export function Moments({ moments, today, onSave }: { moments: Moment[]; today: string; onSave: (moments: Moment[]) => void }) {
  const [open, setOpen] = useState<Moment | 'new' | null>(null)
  const rows = [...moments].sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key))
  return (
    <section class="fr-sec" aria-label="Times together">
      <h2 class="fr-sec__title">Times together</h2>
      {rows.map((m) => (
        <button key={m.key} type="button" class="fr-drow fr-tap" onClick={() => setOpen(m)}>
          <span class="fr-drow__text fr-drow__text--wrap">{[dayMonthYear(m.date), m.what, m.place].filter(Boolean).join(' · ')}</span>
        </button>
      ))}
      <button type="button" class="fr-add" onClick={() => setOpen('new')}>+ Add a time</button>
      {open && <MomentSheet m={open === 'new' ? null : open} moments={moments} today={today} onSave={onSave} onClose={() => setOpen(null)} />}
    </section>
  )
}

function MomentSheet({ m, moments, today, onSave, onClose }: {
  m: Moment | null; moments: Moment[]; today: string; onSave: (moments: Moment[]) => void; onClose: () => void
}) {
  const thisYear = Number(today.slice(0, 4))
  const [when, setWhen] = useState<Parts>(toParts(m?.date ?? today))
  const [what, setWhat] = useState(m?.what ?? '')
  const [place, setPlace] = useState(m?.place ?? '')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)

  function onSubmit(e: Event) {
    e.preventDefault()
    const date = toIso(when)
    const w = what.trim().replace(/\s+/g, ' ')
    const p = place.trim().replace(/\s+/g, ' ')
    if (!date) { setError('Pick day, month and year'); return }
    if (w.length < 1 || w.length > 200) { setError('What: 1 to 200 characters'); return }
    if (m) onSave(moments.map((x) => (x.key === m.key ? { ...x, date, what: w, place: p || null } : x)))
    else {
      let key = newKey(6)
      while (moments.some((x) => x.key === key)) key = newKey(6)
      onSave([...moments, { key, date, what: w, place: p || null }])
    }
    onClose()
  }

  return (
    <EditSheet id="fr-moment-title" title={m ? 'Edit time together' : 'Add a time together'} onClose={onClose}>
      <form class="meal-form" onSubmit={onSubmit}>
        <div class="meal-form__field">When
          <DatePicker label="When" value={when} onChange={setWhen} years={yearRange(1980, thisYear + 1)} />
        </div>
        <label class="meal-form__field">What<input value={what} maxLength={200} placeholder="Dinner out, trip to the mountains…"
          onInput={(e) => setWhat((e.target as HTMLInputElement).value)} /></label>
        <label class="meal-form__field">Place (optional)<input value={place} maxLength={120}
          onInput={(e) => setPlace((e.target as HTMLInputElement).value)} /></label>
        {error && <p class="alert" role="alert">{error}</p>}
        <div class="meal-form__actions">
          <button type="submit" class="btn-primary">Save</button>
          {/* Remove asks once more (D5, review 20.12). */}
          {m && (confirm
            ? <span class="fr-confirm">Remove? <button type="button" class="btn-secondary"
                onClick={() => { onSave(moments.filter((x) => x.key !== m.key)); onClose() }}>Yes</button></span>
            : <button type="button" class="btn-secondary" onClick={() => setConfirm(true)}>Remove</button>)}
        </div>
      </form>
    </EditSheet>
  )
}
