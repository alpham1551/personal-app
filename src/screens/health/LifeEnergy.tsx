import { useRef, useState } from 'preact/hooks'
import { useNow } from '../../ui/useNow'
import { getDay, listDays, peekDay, setCheck } from '../../data/checkins'
import { useSaved } from '../../data/useSaved'
import { listWorkouts, listWorkoutsBetween, peekWorkouts, WORKOUTS_CHANGED } from '../../data/workouts'
import { allItems, EMPTY_DAY, energyDay, pastEnergy, type CheckId, type DayChecks, type EnergyDay, type EnergyDef, type EnergyItem } from '../../health/checks'
import { bucharestDate } from '../../health/measure'
import { addDaysIso, workoutDays } from '../../health/workouts'
import { useHold } from '../../ui/useHold'
import { Icon } from '../../ui/icons'
import { Ring } from '../../ui/Ring'
import { SectionLabel } from '../../ui/SectionLabel'
import { longDate, type CellState } from '../../ui/HistoryChart'
import { HistoryGrid } from '../../ui/HistoryGrid'
import { daysOf, last7 } from '../../ui/historyPeriod'
import { iconOf } from '../../health/checkIcons'
import { useEnergyItems } from '../../data/useEnergyItems'
import { AUTO_HREF } from '../../today/firstThing'
import { EnergyItemSheet } from './EnergyItemSheet'
import { Patterns } from './Patterns'

/** Check-in history starts on 19.12.2026 (the day the app began logging). */
export const HISTORY_START = '2026-12-19'
const isoToUtc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const WD3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Rings per row (20.12): up to 7 in one row; more wrap into rows kept about equally full (8 → 4+4, 9 → 5+4). */
export function ringColumns(n: number): number {
  const rows = Math.max(1, Math.ceil(n / 7))
  return Math.max(1, Math.ceil(n / rows))
}

function dueText(it: EnergyItem, since: number, today: string): string {
  if (it.auto === 'hobbies') {
    const due = it.state === 'late' ? 'late' : `by ${it.deadline}`
    return it.state === 'done' ? 'Done' : it.count?.done ? `${it.count.done} of ${it.count.of} · ${due}` : due
  }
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
  // The history opens on this week (Mon–Sun); the last 7 days always cover it, so it is painted from the saved copy at once.
  const week = daysOf(last7(today))
  const saved = useSaved<{ day: DayChecks; history: Record<string, DayChecks> }>(
    () => {
      const d = peekDay(today)
      return d && { day: d, history: Object.fromEntries(week.map((x) => [x, peekDay(x) ?? EMPTY_DAY])) }
    },
    () => Promise.all([getDay(today), listDays(week[0], week[6])]).then(([day, history]) => ({ day, history })),
    today,
  )
  const workS = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED])
  const { items, error: itemsError } = useEnergyItems(today)
  const [hist, loadRange, histError] = useHistory()
  /** The add / edit pop-up: undefined = closed, null = a new item. */
  const [sheet, setSheet] = useState<EnergyDef | null | undefined>(undefined)
  const [saveError, setSaveError] = useState('')
  const [status, setStatus] = useState('')
  const error = saveError || saved.error || itemsError
  // Long-press (phone) or right-click (laptop) on a row opens Edit.
  const { holdProps, release } = useHold('data-check', (id) => { const d = items.find((x) => x.id === id); if (d) setSheet(d) })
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
    return it.part === 1 ? 'done' : it.part ? 'half' : 'miss'
  }
  const detail = (d: string) => {
    const r = dayOf(d)
    if (!r) return <><span class="hist__dayhead">{longDate(d)}</span><span class="hist__items"><span class="is-off">No data</span></span></>
    return (
      <>
        <span class="hist__dayhead">{longDate(d)} · {Math.round(r.share * 100)}% done{d === today ? ' · now' : ''}</span>
        <span class="hist__items">
          {r.items.map((it) => it.state === 'rest'
            ? <span key={it.id} class="is-off">{it.title} · rest day</span>
            : <span key={it.id} class={it.part ? '' : 'is-off'}>{it.part === 1 ? <Icon name="check" size={14} /> : it.part ? '½' : '–'} {it.title}</span>)}
        </span>
      </>
    )
  }

  const closeSheet = () => { setSheet(undefined); release() }

  return (
    <div class="energy">
      <p class="energy__head" data-testid="energy-head">Life energy · <b>{pct}%</b> done today</p>
      <div class="energy__rings" style={{ gridTemplateColumns: `repeat(${ringColumns(e.items.length)}, minmax(0, 1fr))` }}>
        {e.items.map((it) => it.auto
          ? <Ring key={it.id} share={it.part} size={44} icon={iconOf(it.icon)} label={it.label} sub="" href={AUTO_HREF[it.auto]} name={`Ring · ${it.title}`} />
          : <Ring key={it.id} share={it.state === 'done' ? 1 : 0} size={44} icon={iconOf(it.icon)} label={it.label} sub=""
            onClick={() => toggle(it.id as CheckId)} pressed={it.state === 'done'} name={`Ring · ${it.title}`} />)}
      </div>
      {status && <p class="week-form__status" role="status">{status}</p>}
      {error && <p class="alert" role="alert">{error}</p>}

      <SectionLabel text="Daily checks" />
      <div class="then then--editable" data-testid="checks" {...holdProps}>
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
              <a class="then__link" href={AUTO_HREF[it.auto]}>{inner}</a>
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

      <SectionLabel text="History" />
      {histError && <p class="alert" role="alert">{histError}</p>}
      <HistoryGrid today={today} first={HISTORY_START} filters={filtersOf(items)} cell={cell} share={(d) => dayOf(d)?.share ?? 0} detail={detail} halfOn={items.find((d) => d.auto === 'hobbies')?.id} onRange={loadRange} />

      <Patterns today={today} items={items} />
    </div>
  )
}
