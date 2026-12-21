import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteFriend, patchFriend, type Friend } from '../../data/friends'
import { deleteTodo, listTodos } from '../../data/todos'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { useSaved } from '../../data/useSaved'
import { bucharestDate } from '../../health/measure'
import { CLOSENESS, cityFromKnown, circleFor, toCloseness, isBirthdayTodo, PARTNER, splitList, valuesOf } from '../../friends/friends'
import { DatePicker, toIso, toParts, yearRange, type Parts } from '../../ui/DatePicker'

type Props = { friend: Friend; friends: Friend[]; onClose: () => void; onDeleted: () => void }

const val = (s: string): string | null => (s.trim() ? s.trim() : null)

/** Everything about one friend in one form (20.12). Likes, dislikes and gift ideas are edited on the profile. */
export function FriendSheet({ friend: f, friends, onClose, onDeleted }: Props) {
  const thisYear = Number(bucharestDate(new Date()).slice(0, 4))
  const { data: saved } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const s = saved ?? peekSettings()
  const [form, setForm] = useState({
    name: f.name, nickname: f.nickname ?? '', city: f.city ?? '', circle: f.circle ?? '', closeness: toCloseness(f.closeness) as string,
    know_from: f.know_from ?? '', work: f.work.join(', '), email: f.email ?? '', phone: f.phone ?? '',
    family: f.family ?? '', address: f.address ?? '', notes: f.notes ?? '',
  })
  const [bday, setBday] = useState<Parts>({ d: f.birth_day, m: f.birth_month, y: f.birth_year })
  const [since, setSince] = useState<Parts>(toParts(f.together_since ?? ''))
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const first = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof form) => (e: Event) => setForm({ ...form, [k]: (e.target as HTMLInputElement).value })

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function onSave(e: Event) {
    e.preventDefault()
    setError('')
    const name = form.name.trim().replace(/\s+/g, ' ')
    if (name.length < 1 || name.length > 120) { setError('Name: 1 to 120 characters'); return }
    if ((bday.d == null) !== (bday.m == null)) { setError('Birthday: pick both day and month (the year can stay empty)'); return }
    if (bday.y != null && bday.d == null) { setError('Birthday: pick day and month too'); return }
    const together = toIso(since)
    if (!together && (since.d != null || since.m != null || since.y != null)) { setError('Together since: pick day, month and year, or Clear'); return }
    const moved = bday.d !== f.birth_day || bday.m !== f.birth_month
    // The city is guessed only when circle or "know from" changes, so a later edit (a phone number) never fills it in.
    const knownChanged = val(form.circle) !== f.circle || val(form.know_from) !== f.know_from
    // Only the columns this form edits: chips and the birthday mark, maybe changed meanwhile, are kept (review 20.12).
    const fields: Partial<Friend> = {
      // "partner" in any case is saved as "Partner", the value the partner list and days together look for.
      // An empty city is filled from the city rules (settings); a volunteer goes into the volunteer circle (settings).
      name, nickname: val(form.nickname),
      city: val(form.city) ?? (knownChanged ? cityFromKnown(form.circle, form.know_from, s.city_rules, s.volunteer_circle) : null),
      circle: circleFor(val(form.circle), val(form.know_from), s.volunteer_circle),
      closeness: toCloseness(form.closeness), know_from: val(form.know_from), work: splitList(form.work),
      email: val(form.email), phone: val(form.phone), family: val(form.family), address: val(form.address), notes: val(form.notes),
      birth_day: bday.d, birth_month: bday.m, birth_year: bday.y, together_since: together || null,
      // A moved birthday gets a fresh to-do on the new date.
      ...(moved ? { bday_task_year: null } : {}),
    }
    setBusy(true)
    try {
      if (moved) {
        // The open birthday to-do still has the old date: remove it (a ticked one stays).
        const stale = (await listTodos().catch(() => [])).filter((t) => t.friend_id === f.id && isBirthdayTodo(t) && !t.done)
        for (const t of stale) await deleteTodo(t.id)
      }
      await patchFriend(f.id, fields)
      onClose()
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); setBusy(false) }
  }

  async function onDelete() {
    setBusy(true)
    try { await deleteFriend(f.id); onDeleted() } catch (x) { setError(x instanceof Error ? x.message : String(x)); setBusy(false) }
  }

  const field = (label: string, k: keyof typeof form, extra: Record<string, unknown> = {}) => (
    <label class="meal-form__field">{label}<input value={form[k]} onInput={set(k)} {...extra} /></label>
  )
  const area = (label: string, k: keyof typeof form, max: number) => (
    <label class="meal-form__field">{label}<textarea class="fr-area" value={form[k]} maxLength={max} rows={3} onInput={set(k)} /></label>
  )

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="fr-sheet-title">
        <div class="sheet__head">
          <h2 id="fr-sheet-title" class="sheet__title">Edit friend</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="meal-form" onSubmit={onSave}>
          <label class="meal-form__field">Name<input ref={first} value={form.name} maxLength={120} onInput={set('name')} /></label>
          {field('Nickname', 'nickname', { maxLength: 60 })}
          <div class="meal-form__field">Birthday (year optional)
            <DatePicker label="Birthday" value={bday} onChange={setBday} years={yearRange(1940, thisYear)} yearOptional />
          </div>
          <div class="meal-form__field">Together since (optional)
            <div class="fr-since">
              <DatePicker label="Together since" value={since} onChange={setSince} years={yearRange(1980, thisYear)} />
              {(since.d != null || since.m != null || since.y != null) && (
                <button type="button" class="btn-secondary fr-clear" onClick={() => setSince({ d: null, m: null, y: null })}>Clear</button>
              )}
            </div>
          </div>
          <div class="meal-form__pair">
            {field('City', 'city', { maxLength: 80, list: 'fr-cities' })}
            <label class="meal-form__field">Closeness
              <select class="dd" value={form.closeness} onChange={set('closeness')}>
                {/* 20.12: starts as Acquaintance, moves up to Friend and Close friend; no "not set". */}
                {CLOSENESS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          {field('Circle', 'circle', { maxLength: 80, list: 'fr-circles' })}
          {field('Know them from', 'know_from', { maxLength: 200 })}
          {field('Work (comma between)', 'work', { maxLength: 300 })}
          <div class="meal-form__pair">
            {field('Email', 'email', { maxLength: 200, inputMode: 'email', autoComplete: 'off' })}
            {field('Phone', 'phone', { maxLength: 60, inputMode: 'tel', autoComplete: 'off' })}
          </div>
          {area('Family', 'family', 2000)}
          {area('Address', 'address', 1000)}
          {area('Notes', 'notes', 4000)}
          <datalist id="fr-cities">{valuesOf(friends, 'city').map((c) => <option key={c.value} value={c.value} />)}</datalist>
          {/* "Partner" is always offered, even before anyone has it (review 20.12). */}
          <datalist id="fr-circles">{[...new Set([...valuesOf(friends, 'circle').map((c) => c.value), PARTNER])].map((c) => <option key={c} value={c} />)}</datalist>
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="meal-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
            {confirm
              ? <button type="button" class="btn-secondary" disabled={busy} onClick={onDelete}>Delete {f.name}?</button>
              : <button type="button" class="btn-secondary" disabled={busy} onClick={() => setConfirm(true)}>Delete</button>}
          </div>
        </form>
      </div>
    </div>
  )
}
