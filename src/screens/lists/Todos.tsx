import './todos.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { deleteTodo, listTodos, peekTodos, saveTodo, type Todo, type TodoCategory } from '../../data/todos'
import { bucharestDate } from '../../health/measure'
import { LIST_KINDS, type ListKind } from '../../lists/kinds'
import { LISTS_CHANGED } from '../../lists/events'
import { categoryRings, dueChip, groups, longDay, todoStatus, withPartner } from '../../lists/todos'
import { dateLabel, findDate, suggestDates, withoutDate, type DateGuess } from '../../lists/typedDate'
import { listLooks } from '../../lists/looks'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { isExpired, ringShare } from '../../lists/archive'
import { Archive } from '../../ui/Archive'
import { Checkbox } from '../../ui/Checkbox'
import { Icon, type IconName } from '../../ui/icons'
import { Ring } from '../../ui/Ring'
import { ListLookSheet } from './ListLookSheet'
import { Groceries } from './Groceries'
import { loadGroceries, peekGroceries } from '../../data/groceries'
import { TodoSheet } from './TodoSheet'
import { SwipeRow } from '../../ui/SwipeRow'
import { useHold } from '../../ui/useHold'
import { useUndo } from '../../ui/useUndo'
import { FRIENDS_CHANGED, listFriends, peekFriends, runBirthdays } from '../../data/friends'
import { useSaved } from '../../data/useSaved'
import { firstName, isBirthdayTodo, isSpecialDateTodo } from '../../friends/friends'

const noHero = () => {} // no hero on the Lists screen, also on Groceries (22.12)
type Props = {
  params?: Record<string, string>; now?: Date
  /** The list shown first: from the route, e.g. #/lists/groceries. */ initial?: ListKind
}

export function Todos({ params = {}, now: nowProp, initial = 'Task' }: Props) {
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
  /** 27.12: date words the user kept as text (×), e.g. a film title. */
  const [kept, setKept] = useState<string[]>([])
  const [toast, setToast] = useState('')
  const [editing, setEditing] = useState<Todo | null>(null)
  const [found, setFound] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  const markRef = useRef<HTMLSpanElement>(null)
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
  /** Items to buy, for the 4th ring while another list is shown. */
  const toBuy = useSaved(peekGroceries, loadGroceries, 'groceries', [LISTS_CHANGED]).data?.items.filter((i) => i.qty > 0).length ?? null
  const { data: settings } = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED])
  const looks = listLooks(settings ?? peekSettings())
  const NAME = looks.name
  /** Birthday tasks a cake, special dates a heart (also in the archive), else the list's icon. */
  const todoIcon = (t: Todo): IconName => (isBirthdayTodo(t) ? 'cake' : isSpecialDateTodo(t) ? 'heart' : looks.icon[t.category])
  /** 25.12: the list whose name and icon are being changed. Tap the open list's ring, or hold any ring. */
  const [renaming, setRenaming] = useState<ListKind | null>(null)
  const { holdProps, release } = useHold('data-hold', (k) => setRenaming(k as ListKind))
  const onRing = (k: ListKind) => { if (filter === k) setRenaming(k); else setFilter(k) }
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
   * Enter / Go on the keyboard (the bar is a form, so Android keyboards submit it too): saved in the list on screen (26.12, was: ask which list).
   * The text is read from the field itself, in case the last keystroke has not reached state.
   */
  function onEnter() {
    const text = (addRef.current?.value ?? q).normalize('NFC')
    const hit = findDate(text, today, kept)
    const title = hit ? withoutDate(text, hit) : text.trim().replace(/\s+/g, ' ')
    if (!title) { if (hit) say('Add what to do on that day'); return }
    setError('')
    if (title.length > 200) { setError('Title: 1 to 200 characters'); return }
    void add(title, filter as TodoCategory, hit?.iso ?? null, text) // Groceries has its own bar
  }

  /** Tab or a tap on a guess: the word is finished in the text, where it turns blue. */
  function finishDate(g: DateGuess) {
    setQ(`${q}${g.rest} `)
    setKept([])
    addRef.current?.focus()
  }

  /**
   * The date is the one typed in the bar (27.12), if any; `typedText` goes back in the bar when the save is refused.
   * A partner-list item links to the one Partner friend, if there is exactly one.
   */
  async function add(title: string, cat: TodoCategory, due: string | null, typedText: string) {
    const t: Todo = withPartner({
      id: crypto.randomUUID(), title, category: cat, due, done: false, done_at: null, created_at: now.toISOString(), friend_id: null,
    }, peekFriends() ?? friends)
    setTodos((list) => [t, ...(list ?? [])])
    setQ('')
    setKept([])
    try {
      await queueSave(t)
      say(`Added to ${looks.heading[cat]}${due ? ` · ${dateLabel(due, today).split(' · ')[0]}` : ''}`)
    } catch (e) {
      setTodos((list) => (list ?? []).filter((x) => x.id !== t.id))
      setQ(typedText)
      setKept(kept)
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

  const typed = findDate(q, today, kept)
  const guesses = typed ? [] : suggestDates(q, today)
  /** The blue mark lies behind the field and scrolls with a long text. */
  const alignMark = () => { if (markRef.current && addRef.current) markRef.current.scrollLeft = addRef.current.scrollLeft }
  useLayoutEffect(alignMark, [q])

  const list = todos ?? []
  const rings = categoryRings(list)
  /** The archive follows the filter chip. */
  const archived = list.filter((t) => t.done && t.category === filter)
  /** A link (search, Friend profile) to a ticked to-do: open the archive and outline that row. */
  const linked = params.item ? list.find((t) => t.id === params.item) : undefined
  const linkedArchived = !!linked && linked.done && !(linked.done_at && isExpired(linked.done_at, now))

  return (
    <div class="todos">
      <div class="sec-rings todos__rings" role="group" aria-label="Show" data-testid="todo-rings" {...holdProps}>
        {LIST_KINDS.map((k) => {
          const r = k === 'Groceries' ? (toBuy == null ? null : { share: ringShare(toBuy), left: toBuy }) : todos && rings.find((x) => x.category === k)!
          const sub = r ? `${r.left} left` : '…'
          return (
            <Ring key={k} share={r ? r.share : 0} size={64} icon={looks.icon[k]} label={NAME[k]} sub={sub} pressed={filter === k}
              onClick={() => onRing(k)} holdId={k} name={`${NAME[k]}, ${sub}${filter === k ? ', edit name and icon' : ''}`} />
          )
        })}
      </div>

      {filter === 'Groceries' ? (
        <Groceries params={initial === 'Groceries' && !moved ? params : {}} onHero={noHero} />
      ) : (<>
      <div class="todos__add">
        <form class="todos__bar" onSubmit={(e) => { e.preventDefault(); onEnter() }}>
          <span class="add-field">
            {/* 27.12: the date's words stay in the text on a blue mark; editing them changes the date. They leave the title on Enter. */}
            <span ref={markRef} class="add-field__mark" aria-hidden="true">
              {typed && <>{q.slice(0, typed.start)}<mark>{q.slice(typed.start, typed.end)}</mark>{q.slice(typed.end)}</>}
            </span>
            <input ref={addRef} value={q} aria-label="Add a to-do" placeholder={`Add to ${NAME[filter]}`} maxLength={200}
              enterKeyHint="enter" autoComplete="off" onScroll={alignMark}
              onKeyDown={(e) => { if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && guesses[0]) { e.preventDefault(); finishDate(guesses[0]) } }}
              onInput={(e) => { const v = (e.target as HTMLInputElement).value.normalize('NFC'); setQ(v); if (!v) setKept([]); setToast('') }} />
          </span>
        </form>
        {/* Floats over the list, so nothing jumps. mousedown is stopped so the phone keyboard stays open. */}
        <div class="add-date" aria-live="polite" onMouseDown={(e) => e.preventDefault()}>
          {typed ? (
            <span class="add-date__set">
              <Icon name="calendar" size={18} />{dateLabel(typed.iso, today)}
              <button type="button" class="add-date__x" aria-label="Not a date, keep it as text"
                onClick={() => { setKept([...kept, typed.phrase]); addRef.current?.focus() }}>×</button>
            </span>
          ) : guesses.map((g, i) => (
            <button key={g.iso} type="button" class="add-date__guess" onClick={() => finishDate(g)}>
              <Icon name="calendar" size={18} />{dateLabel(g.iso, today)}{i === 0 && <kbd>Tab</kbd>}</button>
          ))}
        </div>
      </div>

      {error && <p class="alert" role="alert">{error}</p>}

      {todos == null ? (!error && <p class="soon">Loading…</p>) : (() => {
        const gs = groups(list, filter as TodoCategory, looks.heading)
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
              const sub = [t.due ? longDay(t.due) : NAME[t.category], who && withWho, t.queued ? 'not synced yet' : ''].filter(Boolean).join(' · ')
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

      {editing && (
        <TodoSheet todo={editing} now={nowProp} onClose={closeSheet}
          onSaved={(t) => { replace(t); closeSheet() }}
          onDeleted={(id) => { setTodos((l) => (l ?? []).filter((x) => x.id !== id)); closeSheet() }} />
      )}
      </>)}
      {renaming && (
        <ListLookSheet kind={renaming} looks={looks} onClose={() => { setRenaming(null); release() }} />
      )}
    </div>
  )
}
