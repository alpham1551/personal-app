import { useEffect, useRef, useState } from 'preact/hooks'
import { nextName, validName, type Group, type Item } from '../../lists/groceries'
import { norm } from '../../lists/norm'

type Props = {
  item: Item
  items: Item[]
  groups: Group[]
  onSave: (item: Item) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onClose: () => void
}

/**
 * D5: tap a grocery item's name → name, category, quantity (20.12: the row edits, only the checkbox ticks), delete
 * (how often removed 20.12). No deadline: only Tasks have one. Escape or backdrop closes; focus returns.
 */
export function GroceryItemSheet({ item, items, groups, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(item.name)
  const [category, setCategory] = useState(item.category_id)
  const [qty, setQty] = useState(String(item.qty))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    nameRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  const cats = groups.filter((g) => g.kind === 'category')

  async function run(fn: () => Promise<void>) {
    setError('')
    setBusy(true)
    try { await fn(); onClose() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  function save(e: Event) {
    e.preventDefault()
    const n = nextName(name)
    if (!validName(n)) { setError('Name: 1 to 120 characters'); return }
    const twin = items.find((i) => i.id !== item.id && norm(i.name) === norm(n))
    if (twin) { setError(`Already on the list: ${twin.name}`); return }
    const q = Number(qty)
    if (!Number.isInteger(q) || q < 0 || q > 99) { setError('Quantity: 0 to 99'); return }
    // Same rule as − and +: put on the list or taken to 0 by hand = no longer an automatic item.
    const auto = q === item.qty ? item.auto_added : item.qty > 0 && q > 0 && item.auto_added
    void run(() => onSave({ ...item, name: n, category_id: category, qty: q, auto_added: auto }))
  }

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="groc-item-title">
        <form class="groc-item-form" noValidate onSubmit={save}>
          <div class="sheet__head">
            <h2 id="groc-item-title" class="sheet__title">Item</h2>
            <button type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
          </div>
          <label class="field">
            <span class="field__label">Name</span>
            <input ref={nameRef} value={name} maxLength={120} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field">
            <span class="field__label">Category</span>
            <select class="groc-select" value={category} onChange={(e) => setCategory((e.target as HTMLSelectElement).value)}>
              {cats.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label class="field">
            <span class="field__label">Quantity</span>
            <input type="number" inputMode="numeric" min={0} max={99} step={1} value={qty}
              onInput={(e) => setQty((e.target as HTMLInputElement).value)} />
          </label>
          {error && <p class="alert" role="alert">{error}</p>}
          <button type="submit" class="btn-primary" disabled={busy}>Save</button>
          <button type="button" class="btn-secondary groc-delete" disabled={busy} onClick={() => void run(() => onDelete(item.id))}>Delete</button>
        </form>
      </div>
    </div>
  )
}
