import { useEffect, useRef, useState } from 'preact/hooks'
import { MEASURE_KEYS, type Measures } from '../../health/measure'
import { fmtDelta, fmtValue, shortDay } from './format'

export type WeekRow = Measures & { week: number; week_start: string; body_fat: number | null; status: 'done' | 'due' | 'late'; current: boolean }

/** Logged weeks shown before "Show all". */
const FIRST = 6
export const isLogged = (r: WeekRow) => MEASURE_KEYS.some((k) => r[k] != null)

type Group = { kind: 'week'; row: WeekRow; prev: number | null } | { kind: 'gap'; rows: WeekRow[] }

/** Newest first: a card per logged week (with the waist reading before it); weeks in a row without values share one line. The current week always has its own. */
export function groupWeeks(rows: WeekRow[]): Group[] {
  const out: Group[] = []
  rows.forEach((row, i) => {
    if (isLogged(row)) { out.push({ kind: 'week', row, prev: rows.slice(i + 1).find((r) => r.waist_cm != null)?.waist_cm ?? null }); return }
    const last = out[out.length - 1]
    if (last?.kind === 'gap' && !last.rows[0].current) last.rows.push(row)
    else out.push({ kind: 'gap', rows: [row] })
  })
  return out
}

type Props = { rows: WeekRow[]; today: string; onPick: (week: number) => void; /** yyyy-mm: outline that month's weeks */ month?: string }

/** 26.12: every week as a timeline (was a table): the waist as a bar, weight and body fat beside the date. A tap opens the week's form. */
export function WeeksTimeline({ rows, today, onPick, month }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const valid = month && /^\d{4}-\d{2}$/.test(month) ? month : null
  const [all, setAll] = useState(!!valid)
  /** The gap (by its newest week) whose weeks are listed one by one. */
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => {
    if (!valid) return
    setAll(true)
    // Newest first, so the month's first week is the last hit.
    const hits = box.current?.querySelectorAll('.is-hit')
    const el = hits?.[hits.length - 1] as HTMLElement | undefined
    el?.scrollIntoView?.({ block: 'center' })
  }, [valid, rows.length])

  const groups = groupWeeks(rows)
  const logged = groups.filter((g) => g.kind === 'week').length
  let shown = groups
  if (!all && logged > FIRST) {
    let n = 0
    shown = groups.slice(0, groups.findIndex((g) => g.kind === 'week' && ++n === FIRST) + 1)
  }
  const cms = rows.flatMap((r) => (r.waist_cm == null ? [] : [r.waist_cm]))
  const lo = Math.min(...cms), hi = Math.max(...cms)
  const width = (cm: number) => `${Math.round(hi === lo ? 100 : 55 + ((cm - lo) / (hi - lo)) * 45)}%`
  const hit = (r: WeekRow) => (valid && r.week_start.startsWith(valid) ? ' is-hit' : '')
  const day = (r: WeekRow) => shortDay(r.week_start, today)
  const empty = (r: WeekRow) => (
    <button key={r.week} type="button" class={`tl__empty${hit(r)}`} data-week={r.week} onClick={() => onPick(r.week)}>
      <span>{day(r)}{r.current ? ' · this week' : ''}</span><span class="tl__log">Log it</span>
    </button>
  )

  return (
    <div class="tl" data-testid="timeline" ref={box}>
      <div class="tl__head"><h2 class="tl__title">Week by week</h2><span>Tap to edit</span></div>
      {shown.map((g) => {
        if (g.kind === 'gap') {
          const id = g.rows[0].week
          if (g.rows[0].current || open === id || (valid && g.rows.some((r) => hit(r)))) return g.rows.map(empty)
          return <button key={`g${id}`} type="button" class="tl__gap" aria-expanded="false" onClick={() => setOpen(id)}>{g.rows.length} week{g.rows.length === 1 ? '' : 's'} not logged</button>
        }
        const { row: r, prev } = g, cm = r.waist_cm
        const d = cm != null && prev != null ? fmtDelta(cm - prev) : null
        return (
          <button key={r.week} type="button" class={`tl__week${hit(r)}`} data-week={r.week} onClick={() => onPick(r.week)}>
            <span class="tl__row">
              <span class="tl__day">{day(r)}</span>
              <span class="tl__side">
                {r.weight_kg != null && <span><b>{fmtValue('weight_kg', r.weight_kg)}</b> kg</span>}
                {r.body_fat != null && <span><b>{fmtValue('body_fat', r.body_fat)}</b> % fat</span>}
              </span>
            </span>
            {cm == null ? <span class="tl__none">No waist this week</span> : (
              <span class="tl__track">
                <span class={`tl__bar${d?.startsWith('+') ? ' tl__bar--up' : ''}`} style={{ width: width(cm) }}>
                  <b>{fmtValue('waist_cm', cm)} cm</b><span>{d == null ? 'start' : d === '0' ? 'same' : d}</span>
                </span>
              </span>
            )}
          </button>
        )
      })}
      {shown.length < groups.length && <button type="button" class="btn-secondary" onClick={() => setAll(true)}>Show all {logged} logged weeks</button>}
    </div>
  )
}
