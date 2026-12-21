import './todos.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteTodo, listTodos, peekTodos, saveTodo, type Todo, type TodoCategory } from '../../data/todos'
import { bucharestDate } from '../../health/measure'
import { LISTS_CHANGED } from '../../lists/events'
import { categoryRings, dueChip, dueOf, groupNames, groups, longDay, shortNames, todoStatus, withPartner, TODO_CATEGORIES } from '../../lists/todos'
import { loadSettings, partnerLabel, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { isExpired, ringShare } from '../../lists/archive'
import { Archive } from '../../ui/Archive'
import { Checkbox } from '../../ui/Checkbox'
import { Icon, type IconName } from '../../ui/icons'
import { Ring } from '../../ui/Ring'
import { TodoKindPicker } from './TodoKindPicker'
import { Groceries } from './Groceries'
import { loadGroceries, peekGroceries } from '../../data/groceries'
import { TodoSheet } from './TodoSheet'
import { SwipeRow } from '../../ui/SwipeRow'
import { useUndo } from '../../ui/useUndo'
import { FRIENDS_CHANGED, listFriends, peekFriends, runBirthdays } from '../../data/friends'
import { useSaved } from '../../data/useSaved'
import { firstName, isBirthdayTodo, isSpecialDateTodo } from '../../friends/friends'

/** 21.12: Groceries is the 4th list on this screen (the To-dos / Groceries tabs are gone). */
type ListKind = TodoCategory | 'Groceries'
const KINDS: readonly ListKind[] = [...TODO_CATEGORIES, 'Groceries']
const ICON: Record<ListKind, IconName> = { Task: 'check', Partner: 'chat', Recommendation: 'star', Groceries: 'cart' }
const noHero = () => {} // the Lists screen shows the to-dos hero only, also on Groceries (21.12)
/** Birthday tasks a cake, special dates a heart (also in the archive), else the list's icon. */
const todoIcon = (t: Todo): IconName => (isBirthdayTodo(t) ? 'cake' : isSpecialDateTodo(t) ? 'heart' : ICON[t.category])
/** Items left across all 3 to-do lists (20.12 rule A). `loading` = no list yet: an empty ring, never a full one. */
export type TodoSummary = { left: number; late: number; loading?: true }

/** Same block, size and spot as the Groceries hero (F1/§2.8): ring = 5 ÷ (5 + items left), full only at 0 left. */
export function TodoHero({ left, late, loading }: TodoSummary) {
  return (
    <div class="groc-head">
      <Ring share={loading ? 0 : ringShare(left)} size={78} icon="lists" label="To-dos left" sub="" />
      <span class="groc-head__text">
        <span class="groc-head__kicker">To-dos</span>
        <span class="groc-head__title">{loading ? '…' : left ? `${left} left` : 'All clear'}</span>
        <span class="groc-head__sub">{late ? `${late} late` : 'none late'}</span>
      </span>
    </div>
  )
}

type Props = {
  params?: Record<string, string>; now?: Date
  /** Lists draws the hero above; without it the screen draws its own. */ onHero?: (s: TodoSummary | null) => void
  /** The list shown first: the route #/lists/groceries opens Groceries. */ initial?: ListKind
}

export function Todos({ params = {}, now: nowProp, onHero, initial = 'Task' }: Props) {
  const now = nowProp ?? new Date()
  const today = bucharestDate(now)
  const [todos, setTodosState] = useState<Todo[] | null>(peekTodos)
  const todosRef = useRef<Todo[] | null>(todos)
  const setTodos = (next: Todo[] | null | ((cur: Todo[] | null) => Todo[] | null)) => {
    const v = typeof next === 'function' ? next(todosRef.current) : next
    todosRef.current = v
    setTodosState(v)
  }
  /** Saves run one after another, so the server gets them in the order they were made. */
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  /** Rows whose save has not resolved yet: id → newest optimistic row and how many saves are in flight. */
  const pending = useRef(new Map<string, { todo: Todo; n: number }>())
  const loadSeq = useRef(0)
  const [error, setError] = useState('')
  /** 21.12: no "All" filter (unused); the screen opens on Tasks. */
  const [filter, setFilter] = useState<ListKind>(initial)
  /** Route params (add, item) belong to the list the route opened, until the first switch. */
  const [moved, setMoved] = useState(false)
  useEffect(() => { if (filter !== initial) setMoved(true) }, [filter])
  const [q, setQ] = useState('')
  const [asking, setAsking] = useState<string | null>(null) // a typed title waiting for its category
  const [toast, setToast] = useState('')
  const [editing, setEditing] = useState<Todo | null>(null)
  const [found, setFound] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  const barRef = useRef<HTMLFormElement>(null)
  /** Set when the sheet closes: the to-do to focus after the next render ('' = none; null = nothing to do). */
  const refocus = useRef<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const foundTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const shown = useRef('')

  useEffect(() => {
    let live = true
    // Only the newest load is applied; rows still saving keep their optimistic state.
    const load = () => {
      const mine = ++loadSeq.current
      // 20.12: birthdays 7 days ahead become tasks first (never throws).
      return runBirthdays(today).then(listTodos).then(
        (list) => {
          if (!live || mine !== loadSeq.current) return
          const byId = new Map(list.map((t) => [t.id, t]))
          for (const [id, p] of pending.current) byId.set(id, p.todo)
          setTodos([...byId.values()])
        },
        (e) => { if (live && mine === loadSeq.current) setError(e instanceof Error ? e.message : String(e)) },
      )
    }
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    window.addEventListener(LISTS_CHANGED, load)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      window.removeEventListener(LISTS_CHANGED, load)
      document.removeEventListener('visibilitychange', onVisible)
      if (toastTimer.current) clearTimeout(toastTimer.current)
      if (foundTimer.current) clearTimeout(foundTimer.current)
    }
  }, [])

  useEffect(() => { if (params.add === '1') addRef.current?.focus() }, [params.add])

  // After the sheet closes: back to the to-do's row (it may have moved group), or the add bar if it was deleted.
  useEffect(() => {
    if (refocus.current === null || editing) return // an earlier render's effect: wait for the one that closed it
    const id = refocus.current
    refocus.current = null
    const el = (id && document.getElementById(`todo-${id}`)) || addRef.current
    el?.focus()
  })

  // A link to a to-do (search, Friend profile) opens its list first: there is no "All" to show it in (21.12).
  const switchedFor = useRef('')
  useEffect(() => {
    if (!todos || !params.item || switchedFor.current === params.item) return
    const t = todos.find((x) => x.id === params.item)
    if (!t) return
    switchedFor.current = params.item
    setFilter(t.category)
  }, [todos, params.item])

  // From search: scroll to the to-do once and outline it briefly.
  useEffect(() => {
    if (!todos || !params.item || shown.current === params.item) return
    const el = document.getElementById(`todo-${params.item}`)
    if (!el) return
    shown.current = params.item
    el.scrollIntoView?.({ block: 'center' })
    setFound(params.item)
    if (foundTimer.current) clearTimeout(foundTimer.current)
    foundTimer.current = setTimeout(() => setFound(''), 2500)
  }, [todos, params.item, filter]) // filter: the row appears only once its list is shown

  const say = (text: string) => {
    setToast(text)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 3000)
  }
  const replace = (t: Todo) => setTodos((list) => (list ?? []).map((x) => (x.id === t.id ? t : x)))
  const [offerUndo, undoLine] = useUndo()
  const friends = useSaved(peekFriends, listFriends, 'friends', [FRIENDS_CHANGED]).data ?? []
  /** Items to buy, for the 4th ring and button while another list is shown. */
  const toBuy = useSaved(peekGroceries, loadGroceries, 'groceries', [LISTS_CHANGED]).data?.items.filter((i) => i.qty > 0).length ?? null
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const label = partnerLabel(settings ?? peekSettings())
  const SHORT = shortNames(label)
  const NAME: Record<ListKind, string> = { ...SHORT, Groceries: 'Groceries' }
  const friendName = (id: string | null) => { const f = id ? friends.find((x) => x.id === id) : undefined; return f ? firstName(f) : '' }

  /** Swipe → Trash (F7): deleted at once; Undo saves it back with the same id. */
  async function trash(t: Todo) {
    setError('')
    setTodos((list) => (list ?? []).filter((x) => x.id !== t.id))
    offerUndo(`${t.title} deleted`, () => {
      const back: Todo = { ...t }
      delete back.queued
      setTodos((list) => [back, ...(list ?? []).filter((x) => x.id !== t.id)])
      queueSave(back).catch((e) => setError(e instanceof Error ? e.message : String(e)))
    })
    const run = chain.current.then(() => deleteTodo(t.id))
    chain.current = run.catch(() => {})
    try {
      await run
    } catch (e) {
      setTodos((list) => (list ?? []).some((x) => x.id === t.id) ? list : [t, ...(list ?? [])])
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  /** Queue one save after the others; the row counts as optimistic until its save settles. */
  function queueSave(t: Todo): Promise<unknown> {
    const p = pending.current.get(t.id)
    pending.current.set(t.id, { todo: t, n: (p?.n ?? 0) + 1 })
    const run = chain.current.then(() => saveTodo(t))
    const settle = () => {
      const cur = pending.current.get(t.id)
      if (!cur) return
      if (cur.n <= 1) pending.current.delete(t.id)
      else pending.current.set(t.id, { ...cur, n: cur.n - 1 })
    }
    run.then(settle, settle)
    chain.current = run.catch(() => {})
    return run
  }

  /**
   * Enter / Go on the keyboard (the bar is a form, so Android keyboards submit it too): ask what it is.
   * The text is read from the field itself, in case the last keystroke has not reached state.
   */
  function onEnter() {
    const title = (addRef.current?.value ?? q).trim().replace(/\s+/g, ' ')
    if (!title) return
    setError('')
    if (title.length > 200) { setError('Title: 1 to 200 characters'); return }
    setAsking(title)
  }
  function closeAsk() {
    setAsking(null)
    setTimeout(() => addRef.current?.focus(), 0)
  }

  /**
   * One tap on a category saves it. A task gets no date here; tap the row to add one.
   * A partner-list item links to the one Partner friend, if there is exactly one.
   */
  async function add(title: string, cat: TodoCategory) {
    setAsking(null)
    const t: Todo = withPartner({
      id: crypto.randomUUID(), title, category: cat, due: null, done: false, done_at: null, created_at: now.toISOString(), friend_id: null,
    }, peekFriends() ?? friends)
    setTodos((list) => [t, ...(list ?? [])])
    setQ('')
    setFilter(cat) // 21.12: show the list it went to, so it never vanishes from view
    try {
      await queueSave(t)
      say(`Added to ${groupNames(label)[cat]}`)
    } catch (e) {
      setTodos((list) => (list ?? []).filter((x) => x.id !== t.id))
      setQ(title)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  /** Checkbox (20.12): ticked = done now, unticked = back in its list. Reads the newest row, saves after the others. */
  async function setDone(row: Todo, done: boolean) {
    setError('')
    const t = todosRef.current?.find((x) => x.id === row.id) ?? row
    const next: Todo = { ...t, done, done_at: done ? (nowProp ?? new Date()).toISOString() : null }
    delete next.queued
    replace(next)
    try {
      await queueSave(next)
    } catch (e) {
      replace(t)
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  /** Ticked: the row leaves the list at once, into the archive; Undo (5 s) puts it back. */
  function tick(t: Todo) {
    offerUndo('Done', () => void setDone(t, false))
    void setDone(t, true)
  }
  /** From the archive: back in its list. */
  function untick(t: Todo) {
    say('Back in the list')
    void setDone(t, false)
  }

  const openSheet = (t: Todo) => setEditing(t)
  const closeSheet = () => {
    refocus.current = editing?.id ?? ''
    setEditing(null)
  }

  const list = todos ?? []
  const open = list.filter((t) => !t.done)
  const late = open.filter((t) => todoStatus(t, today) === 'late').length
  const summary: TodoSummary = todos ? { left: open.length, late } : { left: 0, late: 0, loading: true }
  useEffect(() => { if (todos) onHero?.(summary) }, [todos, summary.left, summary.late])
  const rings = categoryRings(list)
  /** The archive follows the filter chip. */
  const archived = list.filter((t) => t.done && t.category === filter)
  /** A link (search, Friend profile) to a ticked to-do: open the archive and outline that row. */
  const linked = params.item ? list.find((t) => t.id === params.item) : undefined
  const linkedArchived = !!linked && linked.done && !(linked.done_at && isExpired(linked.done_at, now))
  useEffect(() => () => onHero?.(null), [])

  /** Items left in a list (20.12); null while it loads. */
  const count = (k: ListKind): number | null =>
    k === 'Groceries' ? toBuy : todos ? rings.find((r) => r.category === k)!.left : null
  // 21.12: 4 lists, so the buttons show an icon and the count; the name is the button's label.
  const chips = (
    <div class="todo-seg" role="group" aria-label="Show">
      {KINDS.map((k) => {
        const n = count(k)
        return (
          <button key={k} type="button" class={`todo-seg__btn${filter === k ? ' is-on' : ''}`} aria-pressed={filter === k ? 'true' : 'false'}
            aria-label={n == null ? NAME[k] : `${NAME[k]} ${n}`} onClick={() => setFilter(k)}>
            <Icon name={ICON[k]} size={20} color={filter === k ? '#0B0C0C' : '#FFFFFF'} />
            {n != null && <span class="count">{n}</span>}
          </button>
        )
      })}
    </div>
  )

  return (
    <div class="todos">
      {!onHero && <TodoHero {...summary} />}

      <div class="todos__rings" data-testid="todo-rings">
        {rings.map((r) => (
          <Ring key={r.category} share={todos ? r.share : 0} size={58} icon={ICON[r.category]} label={SHORT[r.category]}
            sub={todos ? `${r.left} left` : ''} pressed={filter === r.category} onClick={() => setFilter(r.category)} />
        ))}
        <Ring share={toBuy == null ? 0 : ringShare(toBuy)} size={58} icon={ICON.Groceries} label={NAME.Groceries}
          sub={toBuy == null ? '' : `${toBuy} left`} pressed={filter === 'Groceries'} onClick={() => setFilter('Groceries')} />
      </div>

      {filter === 'Groceries' ? (
        <Groceries params={initial === 'Groceries' && !moved ? params : {}} onHero={noHero} slot={chips} />
      ) : (<>
      <div class="todos__add">
        <form ref={barRef} class="todos__bar" onSubmit={(e) => { e.preventDefault(); onEnter() }}>
          <input ref={addRef} value={q} aria-label="Add a to-do" placeholder="Task, conversation or recommendation" maxLength={200}
            enterKeyHint="enter" autoComplete="off"
            onInput={(e) => { setQ((e.target as HTMLInputElement).value); setToast('') }} />
        </form>
      </div>

      {chips}
      {error && <p class="alert" role="alert">{error}</p>}

      {todos == null ? (!error && <p class="soon">Loading…</p>) : (() => {
        const gs = groups(list, filter as TodoCategory, label)
        if (!gs.length) return <p class="soon">{archived.length ? 'Nothing left. Ticked items are in the archive below.' : 'Nothing yet'}</p>
        return gs.map((g) => (
          <section key={g.name} class="todo-group">
            <div class="todo-group__head">
              <h2 class="todo-group__name"><span aria-hidden="true" class="section-label__pixels"><span /><span /></span>{g.name}</h2>
              <span class="todo-group__count">{g.count}</span>
            </div>
            {g.items.map((t) => {
              const status = todoStatus(t, today)
              const who = friendName(t.friend_id)
              const withWho = t.category === 'Task' ? who : t.category === 'Partner' ? `with ${who}` : `from ${who}`
              const due = dueOf(t)
              const sub = [due ? longDay(due) : SHORT[t.category], who && withWho, t.queued ? 'not synced yet' : ''].filter(Boolean).join(' · ')
              // 20.12: the checkbox ticks it off; a tap (or right-click) on the rest opens the edit sheet.
              return (
                <SwipeRow key={t.id} label={t.title} onEdit={() => openSheet(t)} onTrash={() => void trash(t)}>
                  <div data-status={status} class={`todo-row todo-row--${status}${found === t.id ? ' is-found' : ''}`}>
                    <Checkbox checked={false} name={t.title} onChange={() => tick(t)} />
                    <button id={`todo-${t.id}`} type="button" class="todo-row__body" onClick={() => openSheet(t)}
                      onContextMenu={(e) => { e.preventDefault(); openSheet(t) }}>
                      <span class="icon-box todo-row__icon"><Icon name={todoIcon(t)} size={20} /></span>
                      <span class="todo-row__text">
                        <span class="todo-row__title">{t.title}</span>
                        <span class="todo-row__sub">{sub}</span>
                      </span>
                      <span class="todo-row__chip">{dueChip(t, today)}</span>
                    </button>
                  </div>
                </SwipeRow>
              )
            })}
          </section>
        ))
      })()}

      {todos != null && (
        <Archive items={archived} tickedAt={(t) => t.done_at ?? ''} itemKey={(t) => t.id} now={now}
          forceOpen={linkedArchived} found={found || null}
          renderRow={(t, label) => (
            <div class="todo-row todo-row--archived">
              <Checkbox checked name={t.title} onChange={() => untick(t)} />
              <span id={`todo-${t.id}`} class="todo-row__body">
                <span class="icon-box todo-row__icon"><Icon name={todoIcon(t)} size={20} /></span>
                <span class="todo-row__text">
                  <span class="todo-row__title arch__name">{t.title}</span>
                  <span class="todo-row__sub">{label}</span>
                </span>
              </span>
            </div>
          )} />
      )}

      {toast && !undoLine && <p class="todos__toast" role="status">{toast}</p>}
      {undoLine}

      {asking && (
        <TodoKindPicker name={asking} anchor={barRef} onPick={(c) => void add(asking, c)} onClose={closeAsk} />
      )}
      {editing && (
        <TodoSheet todo={editing} now={nowProp} onClose={closeSheet}
          onSaved={(t) => { replace(t); closeSheet() }}
          onDeleted={(id) => { setTodos((l) => (l ?? []).filter((x) => x.id !== id)); closeSheet() }} />
      )}
      </>)}
    </div>
  )
}
