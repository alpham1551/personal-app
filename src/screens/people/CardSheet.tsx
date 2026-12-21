import { useEffect, useRef, useState } from 'preact/hooks'
import { saveCard, type MyCard } from '../../data/myCard'
import { linkedinUrl, revolutUrl, whatsappUrl, type Checked } from '../../card/links'

type Props = { card: MyCard | null; onClose: () => void; onSaved: (how: 'saved' | 'queued') => void }

const field = (v: string | null | undefined) => v ?? ''
const revolutShown = (url: string | null | undefined) => (url ? `@${url.replace(/^https:\/\/revolut\.me\//, '')}` : '')

/** Name, title line + the 3 links. Each link field takes the forms people actually type (see card/links.ts). */
export function CardSheet({ card, onClose, onSaved }: Props) {
  const [name, setName] = useState(field(card?.display_name))
  const [title, setTitle] = useState(field(card?.title))
  const [linkedin, setLinkedin] = useState(field(card?.linkedin))
  const [whatsapp, setWhatsapp] = useState(field(card?.whatsapp))
  const [revolut, setRevolut] = useState(revolutShown(card?.revolut))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function onSave(e: Event) {
    e.preventDefault()
    setError('')
    // Read what the fields hold now, not the last render's copy (a tap right after typing can beat the re-render).
    const f = new FormData(e.currentTarget as HTMLFormElement)
    const v = (k: string) => String(f.get(k) ?? '')
    const checked: Checked[] = [linkedinUrl(v('linkedin')), whatsappUrl(v('whatsapp')), revolutUrl(v('revolut'))]
    const bad = checked.find((c): c is { error: string } => 'error' in c)
    if (bad) { setError(bad.error); return }
    const [l, w, r] = checked.map((c) => ('url' in c ? c.url : null))
    const n = v('display_name').trim().replace(/\s+/g, ' ')
    if (n.length > 80) { setError('Name: 80 characters at most'); return }
    const t = v('title').trim()
    if (t.length > 80) { setError('Title line: 80 characters at most'); return }
    setBusy(true)
    try {
      onSaved(await saveCard({ display_name: n || null, title: t || null, linkedin: l, whatsapp: w, revolut: r }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const input = (set: (v: string) => void) => (e: Event) => set((e.target as HTMLInputElement).value)

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="card-sheet-title">
        <div class="sheet__head">
          <h2 id="card-sheet-title" class="sheet__title">Card details</h2>
          <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form class="meal-form" onSubmit={onSave}>
          <label class="meal-form__field">Name (empty = hidden)
            <input ref={first} name="display_name" value={name} maxLength={80} autoComplete="name" onInput={input(setName)} />
          </label>
          <label class="meal-form__field">Title line (empty = hidden)
            <input name="title" value={title} maxLength={80} onInput={input(setTitle)} />
          </label>
          <label class="meal-form__field">LinkedIn profile link
            <input name="linkedin" inputMode="url" autoCapitalize="off" autoComplete="off" value={linkedin} onInput={input(setLinkedin)} />
          </label>
          <label class="meal-form__field">WhatsApp number or wa.me link
            <input name="whatsapp" inputMode="tel" autoComplete="off" value={whatsapp} onInput={input(setWhatsapp)} />
          </label>
          <label class="meal-form__field">Revolut @handle
            <input name="revolut" autoComplete="off" autoCapitalize="off" value={revolut} onInput={input(setRevolut)} />
          </label>
          {error && <p class="alert" role="alert">{error}</p>}
          <div class="meal-form__actions">
            <button type="submit" class="btn-primary" disabled={busy}>Save</button>
          </div>
        </form>
      </div>
    </div>
  )
}
