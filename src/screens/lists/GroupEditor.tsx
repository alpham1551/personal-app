import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteGroup, saveGroup } from '../../data/groceries'
import { nextName, type Group, type Item } from '../../lists/groceries'
import { norm } from '../../lists/norm'

type Props = {
  kind: Group['kind']
  groups: Group[]
  items: Item[]
  onGroups: (groups: Group[]) => void
  onClose: () => void
}

const TITLE = { category: 'Categories', frequency: 'How often' }
const NEW = { category: '+ New category', frequency: '+ New group' }

/** "+ Add or edit" from a dropdown: rename in place, move up/down, add, delete (refused while items use it). */
export function GroupEditor({ kind, groups, items, onGroups, onClose }: Props) {
  const mine = groups.filter((g) => g.kind === kind).sort((a, b) => a.position - b.position)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [added, setAdded] = useState('')
  const [error, setError] = useState('')
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  const replace = (changed: Group[], removed?: string) => {
    const byId = new Map(groups.map((g) => [g.id, g]))
    for (const g of changed) byId.set(g.id, g)
    if (removed) byId.delete(removed)
    onGroups([...byId.values()])
  }

  async function attempt(fn: () => Promise<void>) {
    setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  /** 1–60 characters, not a twin of another group of this kind; else the reason. */
  function problem(name: string, id?: string): string {
    if (name.length < 1 || name.length > 60) return 'Name: 1 to 60 characters'
    const twin = mine.find((g) => g.id !== id && norm(g.name) === norm(name))
    return twin ? `Already there: ${twin.name}` : ''
  }

  function rename(g: Group) {
    const draft = drafts[g.id]
    if (draft === undefined) return
    const name = nextName(draft)
    setDrafts(({ [g.id]: _, ...rest }) => rest)
    if (name === g.name) return
    const why = problem(name, g.id)
    if (why) { setError(why); return }
    const next = { ...g, name }
    void attempt(async () => { await saveGroup(next); replace([next]) })
  }

  function move(i: number, by: -1 | 1) {
    const a = mine[i]
    const b = mine[i + by]
    if (!a || !b) return
    const na = { ...a, position: b.position }
    const nb = { ...b, position: a.position }
    void attempt(async () => { await saveGroup(na); await saveGroup(nb); replace([na, nb]) })
  }

  function remove(g: Group) {
    const n = items.filter((i) => (kind === 'category' ? i.category_id : i.frequency_id) === g.id).length
    if (n > 0) { setError(`Move its ${n} items first`); return }
    void attempt(async () => { await deleteGroup(g.id); replace([], g.id) })
  }

  function add() {
    const name = nextName(added)
    if (!name) return
    const why = problem(name)
    if (why) { setError(why); return }
    const g: Group = { id: crypto.randomUUID(), kind, name, position: Math.max(0, ...mine.map((x) => x.position)) + 1 }
    void attempt(async () => { await saveGroup(g); replace([g]); setAdded('') })
  }

  return (
    <div class="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="groc-groups-title">
        <div class="sheet__head">
          <h2 id="groc-groups-title" class="sheet__title">{TITLE[kind]}</h2>
          <button ref={closeRef} type="button" class="sheet__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {error && <p class="alert" role="alert">{error}</p>}
        <ul class="groc-groups">
          {mine.map((g, i) => (
            <li key={g.id} class="groc-groups__row">
              <input class="groc-groups__name" aria-label={`Name of ${g.name}`} maxLength={60} value={drafts[g.id] ?? g.name}
                onInput={(e) => { const v = (e.target as HTMLInputElement).value; setDrafts((d) => ({ ...d, [g.id]: v })) }}
                onBlur={() => rename(g)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rename(g) } }} />
              <button type="button" class="groc-groups__btn" aria-label={`Move ${g.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" class="groc-groups__btn" aria-label={`Move ${g.name} down`} disabled={i === mine.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button type="button" class="groc-groups__btn" aria-label={`Delete ${g.name}`} onClick={() => remove(g)}>×</button>
            </li>
          ))}
        </ul>
        <input class="groc-groups__add" aria-label={NEW[kind].slice(2)} placeholder={NEW[kind]} maxLength={60} value={added}
          onInput={(e) => setAdded((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
      </div>
    </div>
  )
}
