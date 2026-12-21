import { useEffect, useRef, useState } from 'preact/hooks'
import { useNow } from '../../ui/useNow'
import { getDay, listDays, peekDay, setCheck } from '../../data/checkins'
import { useSaved } from '../../data/useSaved'
import { listWorkouts, listWorkoutsBetween, peekWorkouts, WORKOUTS_CHANGED } from '../../data/workouts'
import { allItems, DEFAULT_ITEMS, EMPTY_DAY, energyDay, pastEnergy, ZONE_TEXT, type CheckId, type DayChecks, type EnergyDay, type EnergyDef, type EnergyItem, type Zone } from '../../health/checks'
import { bucharestDate } from '../../health/measure'
import { addDaysIso, workoutDays } from '../../health/workouts'
import { Icon } from '../../ui/icons'
import { Ring } from '../../ui/Ring'
import { SectionLabel } from '../../ui/SectionLabel'
import { HistoryGrid, longDate, type CellState } from '../../ui/HistoryGrid'
import { iconOf } from '../../health/checkIcons'
import { ENERGY_ITEMS_CHANGED, listItems, peekItems } from '../../data/energyItems'
import { EnergyItemSheet } from './EnergyItemSheet'

/** Check-in history starts on 19.12.2026 (the day the app began logging). */
export const HISTORY_START = '2026-12-19'
const DAY_MS = 86_400_000
const isoToUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const utcToIso = (t: number) => new Date(t).toISOString().slice(0, 10)
const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const WD3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Mon..Sun (yyyy-mm-dd) of the Bucharest week containing dayIso. */
export function weekDays(dayIso: string): string[] {
  const t = isoToUtc(dayIso)
  const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS
  return Array.from({ length: 7 }, (_, i) => utcToIso(monday + i * DAY_MS))
}

/** Zone of a finished day = as seen at its last second. */
export function pastZone(day: DayChecks, dayIso: string, wdays: Set<string> = new Set(), defs: EnergyDef[] = DEFAULT_ITEMS): Zone {
  return pastEnergy(day, dayIso, wdays, defs).zone
}

/** Rings per row (20.12): up to 7 in one row; more wrap into rows kept about equally full (8 → 4+4, 9 → 5+4). */
export function ringColumns(n: number): number {
  const rows = Math.max(1, Math.ceil(n / 7))
  return Math.max(1, Math.ceil(n / rows))
}

/** Long-press this long on a row (phone) opens Edit; right-click does it on the laptop. */
export const LONG_PRESS_MS = 500
/** A finger that moves further than this is scrolling, not pressing. */
const MOVE_PX = 10

function dueText(it: EnergyItem, since: number, today: string): string {
  if (it.auto) {
    if (it.state === 'rest') return 'not needed today'
    if (it.state === 'done') return 'Done'
    return `${it.state === 'late' ? 'late' : `by ${it.deadline}`} · last ${WD3[new Date(isoToUtc(addDaysIso(today, -since))).getUTCDay()]}`
  }
  return it.state === 'done' ? 'Done' : it.state === 'late' ? 'late' : `by ${it.deadline}`
}

/** History filters (F4): overall, then each item the user has or had (removed ones keep their history), in time order. */
const filtersOf = (defs: EnergyDef[]) => [
  { value: 'overall', label: 'Life energy' },
  ...allItems(defs).map((d) => ({ value: d.id, label: d.until ? `${d.title} · removed` : d.title })),
]

type History = { days: Record<string, DayChecks>; loaded: Set<string>; wdays: Set<string> }

/** Loads each period the grid shows as one range: its check-ins, and workouts from 3 days earlier (the 2-day rule). */
function useHistory(): [History, (from: string, to: string) => void, string] {
  const [h, setH] = useState<History>({ days: {}, loaded: new Set(), wdays: new Set() })
  const [error, setError] = useState('')
  const asked = useRef('')
  const load = (from: string, to: string) => {
    const k = `${from}|${to}`
    asked.current = k
    Promise.all([listDays(from, to), listWorkoutsBetween(addDaysIso(from, -3), to)]).then(([days, ws]) => {
      setError('')
      setH((cur) => {
        const loaded = new Set(cur.loaded)
        for (let d = from; d <= to; d = addDaysIso(d, 1)) loaded.add(d)
        return { days: { ...cur.days, ...days }, loaded, wdays: new Set([...cur.wdays, ...workoutDays(ws)]) }
      })
    }, (e) => { if (asked.current === k) setError(e instanceof Error ? e.message : String(e)) })
  }
  return [h, load, error]
}

/** Ticks every 60 s so deadlines turn late without a reload. */
export function LifeEnergy({ now: nowProp }: { now?: Date } = {}) {
  const now = useNow(nowProp)
  const today = bucharestDate(now)
  const week = weekDays(today)
  const saved = useSaved<{ day: DayChecks; history: Record<string, DayChecks> }>(
    () => {
      const d = peekDay(today)
      return d && { day: d, history: Object.fromEntries(week.map((x) => [x, peekDay(x) ?? EMPTY_DAY])) }
    },
    () => Promise.all([getDay(today), listDays(week[0], week[6])]).then(([day, history]) => ({ day, history })),
    today,
  )
  const workS = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED])
  const itemsS = useSaved(peekItems, listItems, today, [ENERGY_ITEMS_CHANGED])
  const [hist, loadRange, histError] = useHistory()
  /** The add / edit pop-up: undefined = closed, null = a new item. */
  const [sheet, setSheet] = useState<EnergyDef | null | undefined>(undefined)
  const press = useRef<{ id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null)
  /** Set when a long-press opened Edit: the click that ends the press must not tick. */
  const opened = useRef(false)
  useEffect(() => () => { if (press.current) clearTimeout(press.current.timer) }, [])
  const [saveError, setSaveError] = useState('')
  const [status, setStatus] = useState('')
  const error = saveError || saved.error || itemsS.error
  const items = itemsS.data ?? peekItems()
  // The checks never wait for workouts: none known yet = none.
  const workouts = workS.data ?? []

  if (!saved.data) return error ? <p class="alert" role="alert">{error}</p> : <p class="soon">Loading…</p>
  const { day, history } = saved.data
  const wdays = workoutDays(workouts)
  const setDay = (id: CheckId, done: boolean) => saved.set((cur) => cur && { ...cur, day: { ...cur.day, [id]: done } })

  const e = energyDay(day, today, now, wdays, items)
  const pct = Math.round(e.share * 100)

  async function toggle(id: CheckId) {
    const next = !day[id]
    setDay(id, next)
    setStatus(''); setSaveError('')
    try {
      const r = await setCheck(today, id, next)
      setStatus(r === 'queued' ? 'Saved offline · will sync' : '')
    } catch (err) {
      setDay(id, !next)
      setSaveError(err instanceof Error ? err.message : String(err))
    }
  }

  const allW = new Set([...hist.wdays, ...wdays])
  const dayOf = (d: string): EnergyDay | null => d === today ? e : hist.loaded.has(d) || history[d] ? pastEnergy(hist.days[d] ?? history[d] ?? EMPTY_DAY, d, allW, items) : null
  const cell = (d: string, f: string): CellState => {
    const r = dayOf(d)
    if (!r) return 'none'
    if (f === 'overall') return r.zone
    const it = r.items.find((i) => i.id === f)
    if (!it) return 'none'
    return it.state === 'done' ? 'done' : 'miss'
  }
  const detail = (d: string) => {
    const r = dayOf(d)
    if (!r) return <><span class="hist__dayhead">{longDate(d)}</span><span class="hist__items"><span class="is-off">No data</span></span></>
    return (
      <>
        <span class="hist__dayhead">{longDate(d)} · {ZONE_TEXT[r.zone]}{d === today ? ' · now' : ''}</span>
        <span class="hist__items">
          {r.items.map((it) => it.state === 'rest'
            ? <span key={it.id} class="is-off">{it.title} · rest day</span>
            : <span key={it.id} class={it.state === 'done' ? '' : 'is-off'}>{it.state === 'done' ? <Icon name="check" size={14} /> : '–'} {it.title}</span>)}
        </span>
      </>
    )
  }

  const editById = (id: string) => { const d = items.find((x) => x.id === id); if (d) setSheet(d) }
  const rowId = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.('[data-check]')?.getAttribute('data-check') ?? null
  const cancelPress = () => { if (press.current) { clearTimeout(press.current.timer); press.current = null } }
  // Long-press (phone) or right-click (laptop) on a row opens Edit. One set of handlers on the list.
  const pressProps = {
    onPointerDown: (ev: PointerEvent) => {
      opened.current = false
      if (ev.button > 0) return // right or middle button: the context menu handles it
      const id = rowId(ev.target)
      if (!id) return
      cancelPress()
      press.current = {
        id, x: ev.clientX, y: ev.clientY,
        timer: setTimeout(() => { press.current = null; opened.current = true; navigator.vibrate?.(15); editById(id) }, LONG_PRESS_MS),
      }
    },
    onPointerMove: (ev: PointerEvent) => {
      const p = press.current
      if (p && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > MOVE_PX) cancelPress()
    },
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onContextMenu: (ev: MouseEvent) => {
      const id = rowId(ev.target)
      if (!id) return
      ev.preventDefault()
      cancelPress()
      if (!opened.current) { opened.current = true; editById(id) }
    },
    onClickCapture: (ev: MouseEvent) => { if (opened.current) { ev.preventDefault(); ev.stopPropagation(); opened.current = false } },
  }
  const closeSheet = () => { setSheet(undefined); opened.current = false }

  return (
    <div class="energy">
      <p class="energy__head" data-testid="energy-head">Life energy · <b>{ZONE_TEXT[e.zone]}</b> · {pct}% done today</p>
      <div class="energy__rings" style={{ gridTemplateColumns: `repeat(${ringColumns(e.items.length)}, minmax(0, 1fr))` }}>
        {e.items.map((it) => it.auto
          ? <Ring key={it.id} share={it.state === 'done' ? 1 : 0} size={44} icon={iconOf(it.icon)} label={it.label} sub="" href="#/health/workouts" name={`Ring · ${it.title}`} />
          : <Ring key={it.id} share={it.state === 'done' ? 1 : 0} size={44} icon={iconOf(it.icon)} label={it.label} sub=""
            onClick={() => toggle(it.id as CheckId)} pressed={it.state === 'done'} name={`Ring · ${it.title}`} />)}
      </div>
      {status && <p class="week-form__status" role="status">{status}</p>}
      {error && <p class="alert" role="alert">{error}</p>}

      <SectionLabel text="Daily checks" />
      <div class="then then--editable" data-testid="checks" {...pressProps}>
        {e.items.map((it) => {
          const done = it.state === 'done'
          const cls = `then__row${it.state === 'late' ? ' then__row--late' : ''}${done ? ' is-done' : ''}`
          const inner = (
            <>
              <span class="icon-box" aria-hidden="true"><Icon name={iconOf(it.icon)} size={20} /></span>
              <span class="then__title">{it.title}</span>
              <span class="then__due">{dueText(it, e.since, today)}</span>
            </>
          )
          return it.auto ? (
            <div key={it.id} class={cls} data-check={it.id} data-status={it.state}>
              <a class="then__link" href="#/health/workouts">{inner}</a>
              <span class="go" aria-hidden="true"><Icon name="right" size={22} /></span>
            </div>
          ) : (
            <div key={it.id} class={cls} data-check={it.id} data-status={it.state}>
              <span class="then__link">{inner}</span>
              <button type="button" class="tick" aria-pressed={done ? 'true' : 'false'}
                aria-label={done ? `Untick ${it.title}` : `Mark ${it.title} done`} onClick={() => toggle(it.id as CheckId)}>
                <span class={`tick__box${done ? ' is-on' : ''}`}>{done && <Icon name="check" size={22} color="#0B0C0C" />}</span>
              </button>
            </div>
          )
        })}
      </div>

      <button type="button" class="energy__add" onClick={() => setSheet(null)}>+ Add</button>
      {sheet !== undefined && (
        <EnergyItemSheet item={sheet} today={today} now={now} onClose={closeSheet}
          onSaved={(queued, note) => { closeSheet(); setStatus([note, queued ? 'Saved offline · will sync' : ''].filter(Boolean).join(' · ')) }} />
      )}

      <div class="week-strip">
        <span class="week-strip__title">This week · history starts 19.12</span>
        <div class="week-strip__days" data-testid="week-strip">
          {week.map((d) => {
            const kind: Zone | 'blank' | 'future' = d < HISTORY_START ? 'blank' : d > today ? 'future'
              : d === today ? e.zone : pastZone(history[d] ?? EMPTY_DAY, d, wdays, items)
            return (
              <span key={d} class={`week-day week-day--${kind}`} data-testid="week-day" data-kind={kind}>
                {WD[new Date(isoToUtc(d)).getUTCDay()]} {Number(d.slice(8))}
              </span>
            )
          })}
        </div>
      </div>

      <SectionLabel text="History" />
      {histError && <p class="alert" role="alert">{histError}</p>}
      <HistoryGrid today={today} first={HISTORY_START} filters={filtersOf(items)} cell={cell} detail={detail} onRange={loadRange} />
    </div>
  )
}
