import './groceries.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { deleteItem, loadGroceries, peekGroceries, runAutoAdd, saveItem, saveTick, saveTrip, saveUntick } from '../../data/groceries'
import { ringShare } from '../../lists/archive'
import { LISTS_CHANGED } from '../../lists/events'
import {
  boughtOn, enterTop, nextName, pastTrips, repoOrder, same, sections, shoppingSaturday, suggest, tickItem, tripExpired, untickItem, validName,
  type Group, type Item, type OpenTrip, type TripLine,
} from '../../lists/groceries'
import { norm } from '../../lists/norm'
import { bucharestDate } from '../../health/measure'
import { Checkbox } from '../../ui/Checkbox'
import { Ring } from '../../ui/Ring'
import { SwipeRow } from '../../ui/SwipeRow'
import { useNow } from '../../ui/useNow'
import { useUndo } from '../../ui/useUndo'
import { CategoryPicker } from './CategoryPicker'
import { GroceryItemSheet } from './GroceryItemSheet'
import { GroupEditor } from './GroupEditor'
import { SectionLabel } from '../../ui/SectionLabel'

export type GroceriesProps = {
  params?: Record<string, string>
  /** When given, the header card is drawn by the parent (above the tabs) from this summary. */
  onHero?: (hero: HeroSummary | null) => void
}
export type HeroSummary = { n: number; auto: number }

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** yyyy-mm-dd → "Sat 26 Dec 2026" (day, month, year: 20.12). */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MON[m - 1]} ${y}`
}
/** 2.01.2027: the trip under way stays on this phone until it is ended, also when the phone closes the app in the store. */
const TRIP = 'groceries:trip'
function savedTrip(): OpenTrip | null {
  try {
    const t = JSON.parse(localStorage.getItem(TRIP) ?? 'null')
    return t?.id && t.started_at ? t : null
  } catch { return null }
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' })
const nItems = (n: number) => `${n} item${n === 1 ? '' : 's'}`
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * Header card: ring + next trip + count (prototype v3 Lists header). 20.12 rule A: the ring fills as the
 * list empties (full only at 0 to buy); while loading it is drawn empty, never full.
 */
export function GroceryHero({ n, auto, loading = false }: HeroSummary & { loading?: boolean }) {
  return (
    <div class="groc-head">
      <Ring share={loading ? 0 : ringShare(n)} size={78} icon="cart" label="Groceries left" sub="" />
      <span class="groc-head__text">
        <span class="groc-head__kicker">Next trip · {dayLabel(shoppingSaturday(new Date()))}</span>
        <span class="groc-head__title">{n} to buy</span>
        {auto > 0 && <span class="groc-head__sub">{auto} added automatically</span>}
      </span>
    </div>
  )
}

export function Groceries({ params = {}, onHero }: GroceriesProps) {
  const [groups, setGroups] = useState<Group[]>(() => peekGroceries()?.groups ?? [])
  const [items, setItemsState] = useState<Item[] | null>(() => peekGroceries()?.items ?? null)
  /** 20.12: archive lines (one per tick), ticked in the last 30 days. */
  const [lines, setLines] = useState<TripLine[]>(() => peekGroceries()?.lines ?? [])
  const now = useNow()
  const [trip, setTripState] = useState(savedTrip)
  /** The list can be opened in the middle of a trip (to add something forgotten); the trip waits. */
  const [away, setAway] = useState(false)
  const shopping = trip !== null && !away
  const [ending, setEnding] = useState(false) // End trip tapped once while something is still to buy
  const [openPast, setOpenPast] = useState<string | null>(null)
  const itemsRef = useRef<Item[]>(items ?? [])
  /** 20.12 round 4: the repository shows one category at a time, none at the start. */
  const [repoCat, setRepoCat] = useState<string | null>(null)
  const [asking, setAsking] = useState<string | null>(null) // a new name waiting for its category
  const [editor, setEditor] = useState<Group['kind'] | null>(null)
  const [sheet, setSheet] = useState<Item | null>(null)
  const [q, setQ] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [flash, setFlash] = useState('')
  const [offerUndo, undoLine] = useUndo()
  const addRef = useRef<HTMLInputElement>(null)
  const editBtn = useRef<HTMLButtonElement>(null)
  const wantAdd = useRef(false) // focus the add bar once the list screen has drawn it
  const focusNext = useRef<(() => HTMLElement | null | undefined) | null>(null)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const live = useRef(true)
  const busy = useRef(0) // this screen's saves that have not settled yet
  const behind = useRef<'server' | 'device' | null>(null) // what the list skipped while a save was out

  function setTrip(t: OpenTrip | null) {
    setTripState(t)
    try { if (t) localStorage.setItem(TRIP, JSON.stringify(t)); else localStorage.removeItem(TRIP) } catch { /* no storage */ }
  }
  function shop() {
    if (!trip) setTrip({ id: crypto.randomUUID(), started_at: new Date().toISOString() })
    setAway(false)
    setEnding(false)
    setQ('')
    window.scrollTo?.(0, 0)
  }
  /** What was bought becomes one past trip; what was not stays on the list. Nothing bought = no trip kept. */
  function endTrip(t: OpenTrip, at: string) {
    const mine = boughtOn(t, lines).map((l) => l.id)
    setTrip(null)
    setAway(false)
    setEnding(false)
    if (!mine.length) return
    setError('')
    setLines((ls) => ls.map((l) => (mine.includes(l.id) ? { ...l, trip_id: t.id } : l)))
    void persist(() => saveTrip({ id: t.id, finished_at: at, day: bucharestDate(new Date(at)) }, mine))
    say(`Trip saved · ${nItems(mine.length)}`)
  }
  const setItems = (next: Item[]) => { itemsRef.current = next; setItemsState(next) }
  const show = (g: { groups: Group[]; items: Item[]; lines: TripLine[] }) => { setGroups(g.groups); setItems(g.items); setLines(g.lines) }
  /** A save made elsewhere in the app (the search bar) is already on this device: no network needed. */
  const showSaved = () => { const g = peekGroceries(); if (g) show(g) }
  /** The server's list. It never lands on a save that is still out: it is asked for again after. */
  const load = () => {
    if (busy.current) { behind.current = 'server'; return Promise.resolve() }
    return loadGroceries().then(
      (g) => {
        if (!live.current) return
        if (busy.current) behind.current = 'server'
        else show(g)
      },
      (e) => { if (live.current) setError(message(e)) },
    )
  }

  useEffect(() => {
    live.current = true
    const onChanged = () => { if (busy.current) behind.current ??= 'device'; else showSaved() }
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    window.addEventListener(LISTS_CHANGED, onChanged)
    document.addEventListener('visibilitychange', onVisible)
    // D4: the weekly auto-add runs before the first load of the week.
    void runAutoAdd(new Date()).catch((e) => { if (live.current) setError(message(e)) }).finally(load)
    return () => {
      live.current = false
      clearTimeout(toastTimer.current)
      window.removeEventListener(LISTS_CHANGED, onChanged)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const loaded = items !== null
  useEffect(() => {
    if (!loaded) return
    // The add bar and the repository are not on the trip screen.
    if (params.add === '1') {
      setAway(true)
      if (addRef.current) addRef.current.focus()
      else wantAdd.current = true
    }
    if (!params.item) return
    setAway(true)
    const target = itemsRef.current.find((i) => i.id === params.item)
    if (target && target.qty === 0) setRepoCat(target.category_id) // shown only once its category is open
    const sel = CSS.escape(params.item)
    const scroll = setTimeout(() => {
      const el = document.querySelector(`[data-item="${sel}"], [data-repo="${sel}"]`) as HTMLElement | null
      el?.scrollIntoView?.({ block: 'center' })
    }, 0)
    setFlash(params.item)
    const t = setTimeout(() => setFlash(''), 2000)
    return () => { clearTimeout(t); clearTimeout(scroll) }
  }, [loaded, params.add, params.item])

  useEffect(() => {
    if (shopping || !wantAdd.current) return
    wantAdd.current = false
    addRef.current?.focus()
  }, [shopping])

  useEffect(() => {
    if (!loaded || !trip || !tripExpired(trip, now)) return
    const last = boughtOn(trip, lines).reduce((m, l) => (Date.parse(l.bought_at) > Date.parse(m) ? l.bought_at : m), trip.started_at)
    endTrip(trip, last)
  }, [loaded, trip, now])

  // After a sheet or editor closes, focus a trigger that still exists (its opener may be gone).
  useEffect(() => {
    const pick = focusNext.current
    if (!pick || sheet || editor || asking) return // an earlier render's effect: wait for the one that closed it
    focusNext.current = null
    pick()?.focus()
  })

  const say = (text: string) => {
    setToast(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 3000)
  }

  /** Saves run one after another, so the server gets them in the order they were made. */
  function persist(fn: () => Promise<unknown>): Promise<boolean> {
    const run = chain.current.then(fn).then(
      () => true,
      (e) => { if (live.current) { setError(message(e)); behind.current = 'server' } return false },
    )
    chain.current = run
    return out(run)
  }
  /** Same queue, but the caller (a sheet) shows the error itself. */
  function queued(fn: () => Promise<unknown>): Promise<unknown> {
    const p = chain.current.then(fn)
    chain.current = p.catch(() => {})
    return out(p)
  }
  /** A save counts as out until it settles; the last one back catches up on what the list skipped. */
  function out<T>(run: Promise<T>): Promise<T> {
    busy.current++
    const done = () => {
      if (--busy.current || !live.current) return
      const missed = behind.current
      behind.current = null
      if (missed === 'server') void load()
      else if (missed === 'device') showSaved()
    }
    run.then(done, done)
    return run
  }

  function change(item: Item) {
    setError('')
    const cur = itemsRef.current
    setItems(cur.some((i) => i.id === item.id) ? cur.map((i) => (i.id === item.id ? item : i)) : [...cur, item])
    void persist(() => saveItem(item))
  }
  const byId = (id: string) => itemsRef.current.find((i) => i.id === id)
  function inc(id: string): Item | undefined {
    const cur = byId(id)
    if (!cur) return
    // Added by hand from 0: no longer an automatic item (U-2).
    const next = { ...cur, qty: Math.min(99, cur.qty + 1), auto_added: cur.qty === 0 ? false : cur.auto_added }
    change(next)
    return next
  }
  function dec(id: string) {
    const cur = byId(id)
    if (!cur) return
    const qty = Math.max(0, cur.qty - 1)
    change({ ...cur, qty, auto_added: qty === 0 ? false : cur.auto_added })
  }
  const incSay = (id: string) => { const n = inc(id); if (n) say(`${n.name} ×${n.qty}`) }
  /** Trash on the current list: off the list (quantity 0), kept in the repository. */
  function takeOff(i: Item) {
    change({ ...i, qty: 0, auto_added: false })
    offerUndo(`${i.name} off the list`, () => { const cur = byId(i.id); if (cur) change({ ...cur, qty: i.qty, auto_added: i.auto_added }) })
  }
  /**
   * The checkbox (only on a trip) = bought now: one line is added, the row moves under what is left. Unticking the
   * row there takes it back.
   */
  function tick(i: Item) {
    const cur = byId(i.id)
    if (!cur) return
    setError('')
    const t = tickItem(cur, new Date(), crypto.randomUUID())
    setItems(itemsRef.current.map((x) => (x.id === cur.id ? t.item : x)))
    setLines((ls) => [...ls, t.line])
    void persist(() => saveTick(t.line, t.item))
  }
  /** 20.12 untick: the line goes, its quantity goes back on the list (added to any re-added since). */
  function untick(line: TripLine) {
    const cur = line.item_id ? byId(line.item_id) : undefined
    if (!cur) return // the item was deleted: its lines went with it
    setError('')
    const next = untickItem(line, cur)
    setItems(itemsRef.current.map((x) => (x.id === cur.id ? next : x)))
    setLines((ls) => ls.filter((l) => l.id !== line.id))
    void persist(() => saveUntick(line, next))
  }
  /** + on a past trip: the same quantity goes on the list again; the trip stays as it was. */
  function again(l: TripLine) {
    const cur = l.item_id ? byId(l.item_id) : undefined
    if (!cur) return
    const next = untickItem(l, cur)
    change(next)
    say(`${next.name} ×${next.qty}`)
  }
  /** Trash in the repository: the item is deleted, its lines on past trips too (20.12). Undo saves the item back with the same id. */
  function remove(i: Item) {
    setError('')
    setItems(itemsRef.current.filter((x) => x.id !== i.id))
    setLines((ls) => ls.filter((l) => l.item_id !== i.id))
    void persist(() => deleteItem(i.id))
    offerUndo(`${i.name} deleted`, () => change(i))
  }
  const stepper = (i: Item) => (
    <span class="groc-row__qty">
      <button type="button" class="groc-btn" aria-label={`One less ${i.name}`} onClick={() => dec(i.id)}>−</button>
      <span class="groc-row__n">{i.qty}</span>
      <button type="button" class="groc-btn groc-btn--more" aria-label={`One more ${i.name}`} onClick={() => inc(i.id)}>+</button>
    </span>
  )

  const cats = groups.filter((g) => g.kind === 'category').sort((a, b) => a.position - b.position)
  // Items still need a frequency_id in the database; new ones get "When needed" without asking (20.12).
  const freqs = groups.filter((g) => g.kind === 'frequency').sort((a, b) => a.position - b.position)
  const catName = (id: string) => cats.find((g) => g.id === id)?.name ?? ''

  /** A new name from the top bar once its category is picked. An existing name adds 1. */
  function createIn(categoryId: string, raw: string): boolean {
    const name = nextName(raw)
    if (!name) return false
    if (!validName(name)) { setError('Name: 1 to 120 characters'); return false }
    const twin = itemsRef.current.find((i) => same(i.name, name))
    if (twin) { incSay(twin.id); return true }
    const freq = freqs.find((g) => norm(g.name) === 'when needed') ?? freqs[freqs.length - 1]
    if (!freq) { setError('No default group for new items'); return false }
    change({
      id: crypto.randomUUID(), name, category_id: categoryId, frequency_id: freq.id,
      position: Math.max(0, ...itemsRef.current.map((i) => i.position)) + 1, qty: 1, auto_added: false,
    })
    say(`${name} added to ${catName(categoryId)}`)
    return true
  }

  /**
   * The bar sits in a form, so the keyboard's Enter / Go key always submits it: Android keyboards
   * often send no Enter key event while a word is underlined (20.12 round 4, "Enter does nothing").
   * The typed text is read from the field itself, in case the last keystroke has not reached state.
   */
  function onTopEnter() {
    const typed = addRef.current?.value ?? q
    if (typed !== q) setQ(typed)
    const a = enterTop(typed, itemsRef.current)
    if (a.kind === 'inc') { incSay(a.item.id); setQ('') }
    else if (a.kind === 'ask') {
      if (!validName(a.name)) { setError('Name: 1 to 120 characters'); return }
      setAsking(a.name)
    }
  }
  function pickCategory(categoryId: string) {
    const name = asking
    setAsking(null)
    if (name && createIn(categoryId, name)) setQ('')
    focusNext.current = () => addRef.current
  }

  function closeEditor() {
    setEditor(null)
    focusNext.current = () => editBtn.current
  }
  /** Back to the item's name; if it was deleted or moved away, its section's new-item input, else the add bar. */
  function closeSheet() {
    const was = sheet
    setSheet(null)
    if (!was) return
    focusNext.current = () => {
      const sel = CSS.escape(was.id)
      const name = document.querySelector<HTMLElement>(`[data-item="${sel}"] .groc-row__name, [data-repo="${sel}"] .groc-row__name`)
      if (name) return name
      return addRef.current
    }
  }

  function onGroups(next: Group[]) {
    setGroups(next)
    const ids = new Set(next.map((g) => g.id))
    setRepoCat((c) => (c && ids.has(c) ? c : null))
  }

  const order = repoOrder(items ?? [], groups)
  const list = (items ?? []).filter((i) => i.qty > 0).sort((a, b) => order(a.id, b.id))
  /** On a trip, everything ticked stays in view, crossed out, under what is left. */
  const bought = trip ? boughtOn(trip, lines).sort((a, b) => order(a.item_id, b.item_id)) : []
  const past = pastTrips(lines.filter((l) => !bought.includes(l)))
  const total = list.length + bought.length
  const auto = list.filter((i) => i.auto_added).length

  // Nothing is reported while loading, so the parent draws an empty ring, not a full one (20.12).
  useEffect(() => { if (loaded) onHero?.({ n: list.length, auto }) }, [loaded, list.length, auto])
  useEffect(() => () => onHero?.(null), [])
  const header = onHero ? null : <GroceryHero n={list.length} auto={auto} loading={!loaded} />

  const status = (
    <>
      {error && <p class="alert" role="alert">{error}</p>}
      {toast && !undoLine && <p class="groc-toast" role="status">{toast}</p>}
      {undoLine}
    </>
  )

  if (!items) return <div class="groc">{header}{status}<p class="soon">Loading…</p></div>

  // 2.01.2027: a trip is its own screen (groceries.css hides the Lists title and circles): tick and untick, nothing else.
  if (shopping) return (
    <div class="groc trip">
      <button type="button" class="wo-back trip__back" onClick={() => { setAway(true); setEnding(false) }}>‹ Groceries</button>
      <h1 class="screen__title">Shopping<span class="screen__cursor">_</span></h1>
      {status}
      <div class="wo-prog" role="progressbar" aria-label="Items bought" aria-valuemin={0} aria-valuemax={total} aria-valuenow={bought.length}>
        <span class="wo-prog__fill" style={{ width: `${total ? Math.round(bought.length / total * 100) : 0}%` }} />
      </div>
      <div class="wo-prog__text"><span>{bought.length} of {total} bought</span><span>since {clock(trip.started_at)}</span></div>
      <div class="gl" data-testid="current-list">
        {list.map((i) => (
          <div key={i.id} data-item={i.id} class="gl-row">
            <span class="gl-row__text">
              <span class="gl-row__name">{i.name}</span>
              <span class="gl-row__cat">{catName(i.category_id)}</span>
            </span>
            <span class="gl-row__n">×{i.qty}</span>
            <Checkbox checked={false} name={i.name} onChange={() => tick(i)} />
          </div>
        ))}
        {bought.map((l) => (
          <div key={l.id} class="gl-row is-bought" data-bought={l.item_id}>
            <span class="gl-row__text">
              <span class="gl-row__name">{l.name}</span>
              <span class="gl-row__cat">{catName(byId(l.item_id!)?.category_id ?? '')}</span>
            </span>
            <span class="gl-row__n">×{l.qty}</span>
            <Checkbox checked name={l.name} onChange={() => untick(l)} />
          </div>
        ))}
      </div>
      <div class="trip-dock">
        <button type="button" class="btn-primary"
          onClick={() => { if (list.length && !ending) setEnding(true); else endTrip(trip, new Date().toISOString()) }}>
          {ending && list.length ? `${list.length} not bought. Tap again to end` : 'End trip'}
        </button>
      </div>
    </div>
  )

  const sugg = suggest(q, items)
  return (
    <div class="groc">
      {header}
      {status}
      <div class="groc-add">
        <form class="groc-add__bar" role="search" onSubmit={(e) => { e.preventDefault(); onTopEnter() }}>
          <input ref={addRef} class="groc-add__input" value={q} placeholder="Find or add an item, press Enter" aria-label="Add a grocery item"
            enterKeyHint="enter" autoComplete="off"
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </form>
        {sugg.length > 0 && (
          <div class="groc-add__sugg" role="group" aria-label="Suggestions">
            {sugg.map((i) => (
              <button key={i.id} type="button" class="groc-add__opt" onClick={() => { incSay(i.id); setQ('') }}>
                <span class="groc-add__name">{i.name}</span>
                <span class="groc-add__note">{catName(i.category_id)}{i.qty > 0 ? ` · on list ×${i.qty}` : ''}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <h2 class="section-label"><span aria-hidden="true" class="section-label__pixels"><span /><span /></span>On the list<span class="section-label__n">{list.length} to buy</span></h2>
      <div class="gl" data-testid="current-list">
        {list.length === 0 ? <p class="soon">Nothing to buy</p> : list.map((i) => (
          <SwipeRow key={i.id} label={i.name} onEdit={() => setSheet(i)} onTrash={() => takeOff(i)}>
            <div data-item={i.id} class={`gl-row${flash === i.id ? ' is-flash' : ''}`}>
              <button type="button" class="gl-row__text groc-row__name" onClick={() => setSheet(i)}>
                <span class="gl-row__name">{i.name}</span>
                <span class="gl-row__cat">{catName(i.category_id)}</span>
              </button>
              {stepper(i)}
            </div>
          </SwipeRow>
        ))}
      </div>

      <div class="groc-repo" data-testid="repository">
      <SectionLabel text="Repository" />
      {/* One toggle per category, none on at the start. Tap = show only that category; tap again = hide. */}
      <div class="groc-toggles" role="group" aria-label="Repository category">
        {cats.map((g) => (
          <button key={g.id} type="button" class={`groc-toggle${repoCat === g.id ? ' is-on' : ''}`} aria-pressed={repoCat === g.id ? 'true' : 'false'}
            onClick={() => setRepoCat(repoCat === g.id ? null : g.id)}>{g.name} <span class="count">{items.filter((i) => i.category_id === g.id).length}</span></button>
        ))}
        <button ref={editBtn} type="button" class="groc-toggle groc-toggle--edit" aria-label="Add or edit categories" onClick={() => setEditor('category')}>✎</button>
      </div>

      {repoCat && sections(items, groups, { category: repoCat }).map(({ group, items: shown, onList }) => (
        <section key={group.id} class="groc-sec" aria-labelledby={`groc-sec-${group.id}`}>
          <div class="groc-sec__head">
            <h2 id={`groc-sec-${group.id}`} class="groc-sec__name">
              <span aria-hidden="true" class="section-label__pixels"><span /><span /></span>{group.name}
            </h2>
            <span class="groc-sec__count">{onList ? `${onList} to buy` : 'nothing yet'}</span>
          </div>
          {shown.length === 0 && <p class="soon">No items yet. Type one above and press Enter.</p>}
          {shown.map((i) => (
            <SwipeRow key={i.id} label={i.name} onEdit={() => setSheet(i)} onTrash={() => remove(i)}>
              <div data-repo={i.id} class={`groc-row${i.qty > 0 ? ' is-on' : ''}${flash === i.id && i.qty === 0 ? ' is-flash' : ''}`}>
                <span class="groc-row__main">
                  <button type="button" class="groc-row__name" onClick={() => setSheet(i)}>{i.name}</button>
                </span>
                {stepper(i)}
              </div>
            </SwipeRow>
          ))}
        </section>
      ))}
      </div>

      {/* 2.01.2027: one entry per shopping trip, the last thing on the screen. Tap = what was bought; + = buy it again. */}
      <div class="past" data-testid="past-trips">
        <SectionLabel text="Past trips" />
        {past.length === 0 && <p class="soon">No trips yet</p>}
        {past.map((t) => {
          const open = openPast === t.key
          return (
            <section key={t.key} class={`past__trip${open ? ' is-open' : ''}`}>
              <button type="button" class="past__head" aria-expanded={open ? 'true' : 'false'} onClick={() => setOpenPast(open ? null : t.key)}>
                <span class="past__text">
                  <span class="past__day">{dayLabel(bucharestDate(new Date(t.at)))}</span>
                  <span class="past__sub">{clock(t.at)} · {nItems(t.lines.length)}</span>
                </span>
                <span class="past__chev" aria-hidden="true">▾</span>
              </button>
              {open && [...t.lines].sort((a, b) => order(a.item_id, b.item_id)).map((l) => (
                <div key={l.id} class="past__row">
                  <span class="past__name">{l.name}</span>
                  <span class="past__qty">×{l.qty}</span>
                  {/* A line of an item deleted before migration 0017 cannot be bought again. */}
                  {l.item_id ? <button type="button" class="groc-btn" aria-label={`Buy ${l.name} again`} onClick={() => again(l)}>+</button> : <span class="past__gap" />}
                </div>
              ))}
            </section>
          )
        })}
        {past.length > 0 && <p class="arch__note">Trips are deleted for good after 30 days.</p>}
      </div>

      {(trip || list.length > 0) && (
        <div class="trip-dock">
          <button type="button" class="btn-primary" onClick={shop}>
            {trip ? `Resume shopping · ${bought.length} of ${total}` : `Start shopping · ${nItems(list.length)}`}
          </button>
        </div>
      )}

      {sheet && (
        <GroceryItemSheet item={sheet} items={items} groups={groups} onClose={closeSheet}
          onSave={async (next) => {
            setError('')
            await queued(() => saveItem(next))
            setItems(itemsRef.current.map((i) => (i.id === next.id ? next : i)))
          }}
          onDelete={async (id) => {
            setError('')
            await queued(() => deleteItem(id))
            setItems(itemsRef.current.filter((i) => i.id !== id))
          }} />
      )}
      {asking && (
        <CategoryPicker name={asking} title="Which category?" options={cats.map((g) => ({ id: g.id, label: g.name }))}
          onPick={pickCategory} onClose={() => { setAsking(null); focusNext.current = () => addRef.current }} />
      )}
      {editor && <GroupEditor kind={editor} groups={groups} items={items} onGroups={onGroups} onClose={closeEditor} />}
    </div>
  )
}
