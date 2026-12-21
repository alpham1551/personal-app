import { useState } from 'preact/hooks'
import type { FriendDetail } from '../../friends/friends'
import { EditSheet } from './EditSheet'

/** Sections in the order they first appear; each keeps its rows' stored order and their index in the list. */
export function bySection(details: FriendDetail[]): { name: string; rows: { d: FriendDetail; i: number }[] }[] {
  const out: { name: string; rows: { d: FriendDetail; i: number }[] }[] = []
  details.forEach((d, i) => {
    const sec = out.find((s) => s.name === d.section)
    if (sec) sec.rows.push({ d, i })
    else out.push({ name: d.section, rows: [{ d, i }] })
  })
  return out
}

/** A new line goes right after the last line of its section (a new section goes last), so no section moves. */
export function insertDetail(details: FriendDetail[], d: FriendDetail): FriendDetail[] {
  let at = -1
  details.forEach((x, i) => { if (x.section === d.section) at = i })
  return at < 0 ? [...details, d] : [...details.slice(0, at + 1), d, ...details.slice(at + 1)]
}

/** The first http(s) link in a line, opened from a button beside it (e.g. a shared sheet linked from Details). */
export function firstUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s)]+/)
  return m ? m[0] : null
}

type Open = { i: number | null; section: string; label: string; value: string; newSection: boolean }

/** What is known about them, under free-text headings (20.12). Values keep their line breaks and wrap, never cut. */
export function Details({ details, onSave }: { details: FriendDetail[]; onSave: (details: FriendDetail[]) => void }) {
  const [open, setOpen] = useState<Open | null>(null)
  const secs = bySection(details)
  return (
    <section class="fr-sec" aria-label="Details">
      <h2 class="fr-sec__title">Details</h2>
      {secs.length === 0 && <p class="fr-quiet">Nothing yet: childhood, favourites, logistics, gift history…</p>}
      {secs.map((s) => (
        <div key={s.name} class="fr-dsec" role="group" aria-label={s.name}>
          <h3 class="fr-dsec__title">{s.name}</h3>
          {s.rows.map(({ d, i }) => (
            <div key={i} class="fr-dline">
              <button type="button" class="fr-drow fr-tap" onClick={() => setOpen({ i, ...d, newSection: false })}>
                <span class="fr-drow__text fr-drow__text--wrap">{d.label && <b>{d.label}</b>}{d.label && ' — '}{d.value}</span>
              </button>
              {firstUrl(d.value) && <a class="fr-open" href={firstUrl(d.value)!} target="_blank" rel="noopener noreferrer" aria-label={`Open ${d.label || 'link'}`}>Open link ↗</a>}
            </div>
          ))}
          <button type="button" class="fr-add" onClick={() => setOpen({ i: null, section: s.name, label: '', value: '', newSection: false })}>+ Add a line</button>
        </div>
      ))}
      <button type="button" class="fr-add" onClick={() => setOpen({ i: null, section: '', label: '', value: '', newSection: true })}>+ Add a section</button>
      {open && <DetailSheet open={open} details={details} sections={secs.map((s) => s.name)} onSave={onSave} onClose={() => setOpen(null)} />}
    </section>
  )
}

function DetailSheet({ open, details, sections, onSave, onClose }: {
  open: Open; details: FriendDetail[]; sections: string[]; onSave: (details: FriendDetail[]) => void; onClose: () => void
}) {
  const [form, setForm] = useState({ section: open.section, label: open.label, value: open.value })
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const set = (k: keyof typeof form) => (e: Event) => setForm({ ...form, [k]: (e.target as HTMLInputElement).value })

  function onSubmit(e: Event) {
    e.preventDefault()
    const section = form.section.trim().replace(/\s+/g, ' ')
    const label = form.label.trim().replace(/\s+/g, ' ')
    const value = form.value.trim()
    if (section.length < 1 || section.length > 60) { setError('Section: 1 to 60 characters'); return }
    if (value.length < 1 || value.length > 2000) { setError('Text: 1 to 2000 characters'); return }
    const d = { section, label, value }
    onSave(open.i === null ? insertDetail(details, d) : details.map((x, i) => (i === open.i ? d : x)))
    onClose()
  }

  const title = open.i !== null ? 'Edit line' : open.newSection ? 'Add a section' : `Add to ${open.section}`
  return (
    <EditSheet id="fr-detail-title" title={title} onClose={onClose}>
      <form class="meal-form" onSubmit={onSubmit}>
        <label class="meal-form__field">Section<input value={form.section} maxLength={60} list="fr-sections" placeholder="Childhood, Favourites…" onInput={set('section')} /></label>
        <label class="meal-form__field">Label (optional)<input value={form.label} maxLength={80} placeholder="Favourite colour" onInput={set('label')} /></label>
        <label class="meal-form__field">Text<textarea class="fr-area" value={form.value} maxLength={2000} rows={3} onInput={set('value')} /></label>
        <datalist id="fr-sections">{sections.map((s) => <option key={s} value={s} />)}</datalist>
        {error && <p class="alert" role="alert">{error}</p>}
        <div class="meal-form__actions">
          <button type="submit" class="btn-primary">Save</button>
          {/* Remove asks once more, like a to-do's Delete (D5, review 20.12): a long note is gone for good. */}
          {open.i !== null && (confirm
            ? <span class="fr-confirm">Remove? <button type="button" class="btn-secondary"
                onClick={() => { onSave(details.filter((_, i) => i !== open.i)); onClose() }}>Yes</button></span>
            : <button type="button" class="btn-secondary" onClick={() => setConfirm(true)}>Remove</button>)}
        </div>
      </form>
    </EditSheet>
  )
}
