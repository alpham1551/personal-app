import { useRef, useState } from 'preact/hooks'
import { patchFriend, type Friend } from '../../data/friends'
import { listTodos, peekTodos, saveTodo, type Todo, type TodoCategory } from '../../data/todos'
import { useSaved } from '../../data/useSaved'
import { bucharestDate } from '../../health/measure'
import { LISTS_CHANGED } from '../../lists/events'
import { kindLabels, longDay, shortNames, TODO_CATEGORIES } from '../../lists/todos'
import { loadSettings, partnerLabel, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import {
  BIRTHDAY_AHEAD, birthdayText, closenessTone, daysTogether, daysToBirthday, displayName, firstName, inDays, isBirthdayTodo, isSpecialDateTodo, nextBirthday,
} from '../../friends/friends'
import { Icon, type IconName } from '../../ui/icons'
import { CategoryPicker } from '../lists/CategoryPicker'
import { ChipList } from './ChipList'
import { Details } from './Details'
import { dayMonthYear } from './EditSheet'
import { Moments } from './Moments'
import { SpecialDates } from './SpecialDates'
import { FriendSheet } from './FriendSheet'

const ICON: Record<TodoCategory, IconName> = { Task: 'check', Partner: 'chat', Recommendation: 'star' }
/** Birthday to-dos get a cake, special-date ones a heart ("clearly visible", 20.12), the rest their category's icon. */
const todoIcon = (t: Todo): IconName => (isBirthdayTodo(t) ? 'cake' : isSpecialDateTodo(t) ? 'heart' : ICON[t.category])

/**
 * One friend: days together (partner), birthday + gift ideas first when it is 7 days away or less, special dates,
 * likes green, dislikes red, details, times together, then what is from or for them (20.12).
 */
export function FriendProfile({ id, friends, error }: { id: string; friends: Friend[] | null; error: string }) {
  const today = bucharestDate(new Date())
  const todosS = useSaved<Todo[]>(peekTodos, listTodos, 'todos', [LISTS_CHANGED])
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const label = partnerLabel(settings ?? peekSettings())
  const SHORT = shortNames(label)
  const KIND = kindLabels(label)
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  // Chip edits show at once and build on each other (two fast adds never undo one another), and
  // each sends only its own column, so the Edit sheet's changes are never overwritten (review 20.12).
  // The overlay holds only those columns and clears when the last chip save lands.
  const [overlay, setOverlay] = useState<Partial<Friend>>({})
  const overlayRef = useRef<Partial<Friend>>({})
  const inFlight = useRef(0)

  const saved = friends?.find((x) => x.id === id)
  const f = saved && { ...saved, ...overlay }
  if (!f) {
    return (
      <main class="screen friends">
        <a class="fr-back" href="#/friends"><Icon name="left" size={20} /> Friends</a>
        {error && <p class="alert" role="alert">{error}</p>}
        <p class="soon">{friends === null ? 'Loading…' : 'This person is not in your friends any more'}</p>
      </main>
    )
  }

  const first = firstName(f)
  const n = daysToBirthday(f, today)
  const next = nextBirthday(f, today)
  const soon = n !== null && n <= BIRTHDAY_AHEAD
  const turns = f.birth_year && next ? Number(next.slice(0, 4)) - f.birth_year : null
  const together = daysTogether(f, today)
  const tone = closenessTone(f.closeness)
  const theirs = (todosS.data ?? []).filter((t) => t.friend_id === f.id)
    .sort((a, b) => (a.done === b.done ? b.created_at.localeCompare(a.created_at) : a.done ? 1 : -1))
  function save(patch: Partial<Friend>) {
    overlayRef.current = { ...overlayRef.current, ...patch }
    setOverlay(overlayRef.current)
    inFlight.current++
    patchFriend(f!.id, patch)
      .catch((x) => setErr(x instanceof Error ? x.message : String(x)))
      .finally(() => { if (--inFlight.current === 0) { overlayRef.current = {}; setOverlay({}) } })
  }

  function onEnter(e: Event) {
    e.preventDefault()
    const title = (addRef.current?.value ?? text).trim().replace(/\s+/g, ' ')
    if (!title) return
    if (title.length > 200) { setErr('Title: 1 to 200 characters'); return }
    setErr('')
    setAsking(title)
  }
  async function add(title: string, category: TodoCategory) {
    setAsking(null)
    const t: Todo = { id: crypto.randomUUID(), title, category, due: null, done: false, done_at: null, created_at: new Date().toISOString(), friend_id: f!.id }
    try { await saveTodo(t); setText('') } catch (x) { setErr(x instanceof Error ? x.message : String(x)) }
  }

  const gifts = f.gifts.length ? f.gifts : f.likes
  const blocks: [string, string | null][] = [
    ['Know them from', f.know_from], ['Family', f.family], ['Address', f.address], ['Notes', f.notes],
  ]

  return (
    <main class="screen friends fr-profile">
      <div class="fr-top">
        <a class="fr-back" href="#/friends"><Icon name="left" size={20} /> Friends</a>
        <button type="button" class="btn-secondary fr-edit" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <h1 class="screen__title fr-name">{displayName(f)}</h1>
      {f.nickname && <p class="fr-nick">“{f.nickname}”</p>}
      <div class="fr-meta">
        <span class="fr-chip">{f.city ?? 'No city yet'}</span>
        {f.circle && <span class="fr-chip">{f.circle}</span>}
        <span class={`fr-chip${tone ? ` fr-chip--${tone}` : ''}`}>{f.closeness}</span>
      </div>
      {(error || err) && <p class="alert" role="alert">{err || error}</p>}

      {together !== null && (
        <p class="fr-together"><Icon name="heart" size={18} /> <b>{together} {together === 1 ? 'day' : 'days'} together</b> · since {dayMonthYear(f.together_since!)}</p>
      )}
      {soon ? (
        <section class="fr-card fr-card--bday" aria-label="Birthday">
          <span class="fr-card__kicker"><Icon name="cake" size={16} /> Birthday {inDays(n!)}</span>
          <span class="fr-card__big">{longDay(next!)}{turns ? ` · turns ${turns}` : ''}</span>
          <span class="fr-card__kicker">{f.gifts.length ? 'Gift ideas' : gifts.length ? 'Gift ideas from their likes' : 'No gift ideas yet: add some below'}</span>
          {gifts.length > 0 && <div class="fr-chips">{gifts.map((g) => <span key={g} class="fr-chip fr-chip--on-blue">{g}</span>)}</div>}
        </section>
      ) : (
        <p class="fr-line"><Icon name="cake" size={18} color="#9BA3AF" /> {f.birth_day ? `Birthday ${birthdayText(f)} · ${inDays(n!)}` : 'No birthday yet · Edit to add'}</p>
      )}
      <SpecialDates f={f} today={today} onSave={(special_dates) => save({ special_dates })} />

      <ChipList title="Likes" tone="like" items={f.likes} placeholder="Add a like, press Enter" onChange={(likes) => save({ likes })} />
      <ChipList title="Dislikes" tone="dislike" items={f.dislikes} placeholder="Add a dislike, press Enter" onChange={(dislikes) => save({ dislikes })} />
      <ChipList title="Gift ideas" tone="gift" items={f.gifts} placeholder="Add a gift idea, press Enter" onChange={(gifts) => save({ gifts })} />
      <Details details={f.details} onSave={(details) => save({ details })} />
      <Moments moments={f.moments} today={today} onSave={(moments) => save({ moments })} />

      <section class="fr-sec" aria-label={`From and for ${first}`}>
        <h2 class="fr-sec__title">From and for {first}</h2>
        {theirs.length === 0 && <p class="fr-quiet">Nothing yet: films, books, tasks and conversations you add here show up in Lists too.</p>}
        {theirs.map((t) => (
          <a key={t.id} class={`fr-todo${t.done ? ' is-done' : ''}`} href={`#/lists/todos?item=${t.id}`}>
            <span class="icon-box"><Icon name={todoIcon(t)} size={20} /></span>
            <span class="fr-todo__text">
              <span class="fr-todo__title">{t.title}</span>
              <span class="fr-todo__sub">{[SHORT[t.category], t.category === 'Task' && t.due ? longDay(t.due) : '', t.done ? 'done' : ''].filter(Boolean).join(' · ')}</span>
            </span>
          </a>
        ))}
        <form class="fr-bar" onSubmit={onEnter}>
          <input ref={addRef} value={text} aria-label={`Add a task, film, book or conversation for ${first}`} placeholder="Add a task, film, book or conversation"
            maxLength={200} enterKeyHint="enter" autoComplete="off" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        </form>
      </section>

      {f.work.length > 0 && (
        <section class="fr-sec"><h2 class="fr-sec__title">Work</h2>
          <div class="fr-chips">{f.work.map((w) => <span key={w} class="fr-chip">{w}</span>)}</div>
        </section>
      )}
      {(f.email || f.phone) && (
        <section class="fr-sec"><h2 class="fr-sec__title">Contact</h2>
          <div class="fr-block">
            {f.email && <a href={`mailto:${f.email}`}>{f.email}</a>}
            {f.phone && <a href={`tel:${f.phone.replace(/\s+/g, '')}`}>{f.phone}</a>}
          </div>
        </section>
      )}
      {blocks.filter(([, v]) => v).map(([title, v]) => (
        <section key={title} class="fr-sec"><h2 class="fr-sec__title">{title}</h2><p class="fr-block">{v}</p></section>
      ))}

      {asking && (
        <CategoryPicker name={asking} title={`From or for ${first}: what is it?`} options={TODO_CATEGORIES.map((c) => ({ id: c, label: KIND[c] }))}
          onPick={(c) => void add(asking, c as TodoCategory)} onClose={() => setAsking(null)} />
      )}
      {editing && <FriendSheet friend={f} friends={friends ?? []} onClose={() => setEditing(false)}
        onDeleted={() => { setEditing(false); location.hash = '#/friends' }} />}
    </main>
  )
}
