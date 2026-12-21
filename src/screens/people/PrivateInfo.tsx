import { useEffect, useRef, useState } from 'preact/hooks'
import { deletePrivate, listPrivate, peekPrivate, PRIVATE_CHANGED, savePrivate, type PrivateLine } from '../../data/myPrivate'
import { useSaved } from '../../data/useSaved'
import { loadSettings, peekSettings, SETTINGS_CHANGED, type Settings } from '../../data/settings'
import { Icon } from '../../ui/icons'
import { SwipeRow } from '../../ui/SwipeRow'
import { useUndo } from '../../ui/useUndo'

/** Labels offered when nothing is saved yet, used while settings have none. */
export const GENERIC_SUGGESTED = ['IBAN', 'Home address']
/** Labels offered when nothing is saved yet: the user's list from settings, else the generic one. Values are typed in the app only. */
export const suggestedLabels = (s: Settings): string[] => s.private_suggested ?? GENERIC_SUGGESTED

/**
 * IBANs, addresses and other details looked up often, behind a switch (no fingerprint).
 * Off every time My card opens and whenever the app goes to the background. Tap a line to edit it, Copy copies the value.
 */
export function PrivateInfo({ say }: { say: (msg: string) => void }) {
  const [on, setOn] = useState(false)
  const [editing, setEditing] = useState<PrivateLine | null>(null)
  const [err, setErr] = useState('')
  const [seeding, setSeeding] = useState(false)
  const seedingRef = useRef(false) // a double tap lands before the button re-renders disabled
  const [offerUndo, undoLine] = useUndo()
  const { data } = useSaved<PrivateLine[]>(peekPrivate, listPrivate, on ? 'private-on' : 'private-off', [PRIVATE_CHANGED])
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const suggested = suggestedLabels(settings ?? peekSettings())

  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') { setOn(false); setEditing(null) } }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  const lines = data ?? []
  const nextPos = lines.reduce((m, l) => Math.max(m, l.position), 0) + 1
  const blank = (label: string, position: number): PrivateLine => ({ id: crypto.randomUUID(), label, value: '', position, created_at: new Date().toISOString() })

  async function copy(l: PrivateLine) {
    try { await navigator.clipboard.writeText(l.value); say(`${l.label} copied`) } catch (e) { say(`Copy failed: ${e instanceof Error ? e.message : String(e)}`) }
  }
  async function trash(l: PrivateLine) {
    offerUndo(`${l.label} deleted`, () => { savePrivate({ ...l }).catch((e) => setErr(e instanceof Error ? e.message : String(e))) })
    try { await deletePrivate(l.id) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <section class="priv" aria-label="Private info">
      <button type="button" role="switch" aria-checked={on ? 'true' : 'false'} class={`priv-switch${on ? ' is-on' : ''}`} onClick={() => { setOn(!on); setEditing(null) }}>
        <span class="priv-switch__text">
          <strong>Private info</strong>
          <span>{on ? 'Showing · off again when you leave' : 'Hidden · IBANs, addresses'}</span>
        </span>
        <span class="priv-switch__track" aria-hidden="true"><span class="priv-switch__knob" /></span>
      </button>
      {on && (
        <div class="priv-lines">
          {err && <p class="alert" role="alert">{err}</p>}
          {data === null && <p class="card-note">Loading…</p>}
          {lines.map((l) => (
            <SwipeRow key={l.id} label={l.label} onEdit={() => setEditing(l)} onTrash={() => void trash(l)}>
              <div class="priv-line">
                <button type="button" class="priv-line__main" aria-label={`Edit ${l.label}`} onClick={() => setEditing(l)}>
                  <span class="priv-line__label">{l.label}</span>
                  <span class={`priv-line__value${l.value ? '' : ' is-empty'}`}>{l.value || 'Empty · tap to add'}</span>
                </button>
                {l.value && <button type="button" class="priv-line__copy" aria-label={`Copy ${l.label}`} onClick={() => void copy(l)}><Icon name="copy" size={18} /> Copy</button>}
              </div>
            </SwipeRow>
          ))}
          {data !== null && lines.length === 0 && (
            <button type="button" class="btn-secondary" disabled={seeding} onClick={() => {
              if (seedingRef.current) return
              seedingRef.current = true
              setSeeding(true)
              Promise.all(suggested.map((s, i) => savePrivate(blank(s, i + 1))))
                .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
                .finally(() => { seedingRef.current = false; setSeeding(false) })
            }}>
              Start with suggested lines
            </button>
          )}
          <button type="button" class="priv-add" onClick={() => setEditing(blank('', nextPos))}>Add a line</button>
        </div>
      )}
      {undoLine}
      {editing && <LineSheet line={editing} onClose={() => setEditing(null)} onSaved={(how) => { setEditing(null); say(how === 'queued' ? 'Saved on this phone · will sync' : 'Saved') }} />}
    </section>
  )
}

function LineSheet({ line, onClose, onSaved }: { line: PrivateLine; onClose: () => void; onSaved: (how: 'saved' | 'queued') => void }) {
  const [label, setLabel] = useState(line.label)
  const [value, setValue] = useState(line.value)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => {
    (line.label ? null : first.current)?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  async function save(e: Event) {
    e.preventDefault()
    const l = label.trim().replace(/\s+/g, ' ')
    if (l.length < 1 || l.length > 60) { setError('Label: 1 to 60 characters'); return }
    if (value.length > 500) { setError('Value: up to 500 characters'); return }
    setBusy(true)
    try { onSaved(await savePrivate({ ...line, label: l, value: value.trim() })) } catch (x) { setError(x instanceof Error ? x.message : String(x)); setBusy(false) }
  }
  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="priv-sheet-title">
        <div class="sheet__head">
          <h2 id="priv-sheet-title" class="sheet__title">{line.label ? 'Edit line' : 'New line'}</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="meal-form" onSubmit={save}>
          <label class="meal-form__field">Label<input ref={first} value={label} maxLength={60} placeholder="e.g. IBAN · Bank (EUR)" onInput={(e) => setLabel((e.target as HTMLInputElement).value)} /></label>
          <label class="meal-form__field">Value<textarea class="priv-area" value={value} maxLength={500} rows={3} autoComplete="off" spellcheck={false}
            onInput={(e) => setValue((e.target as HTMLTextAreaElement).value)} /></label>
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="meal-form__actions"><button type="submit" class="btn-primary" disabled={busy}>Save</button></div>
        </form>
      </div>
    </div>
  )
}
