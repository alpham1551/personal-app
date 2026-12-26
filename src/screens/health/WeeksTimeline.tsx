import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { MEASURE_KEYS, type Measures } from '../../health/measure'
import { Icon } from '../../ui/icons'
import { fmtDelta, fmtValue, QUARTER_MONTHS, quarterOf, weekRange } from './format'

export type WeekRow = Measures & { week: number; week_start: string; body_fat: number | null; status: 'done' | 'due' | 'late'; current: boolean }

export const isLogged = (r: WeekRow) => MEASURE_KEYS.some((k) => r[k] != null)
export const rangeOf = (r: WeekRow, year = false) => weekRange(r.week_start, r.week === 0, year)

export type Quarter = {
  id: string; name: string; months: string
  /** Newest first: the logged weeks, and this week even when it is still empty. */
  shown: { row: WeekRow; prev: number | null }[]
  /** Past weeks without values: only listed under "Add a past week". */
  missing: WeekRow[]
  /** Last waist of the quarter against the last one before it (or, in the first quarter, its own first). */
  change: number | null
}

/** Weeks by quarter, newest first. A week belongs to the quarter that has most of its days. */
export function groupQuarters(rows: WeekRow[]): Quarter[] {
  const out: Quarter[] = []
  rows.forEach((row, i) => {
    const { year, q } = quarterOf(row.week_start)
    const id = `${year}-${q}`
    let g = out[out.length - 1]
    if (g?.id !== id) out.push(g = { id, name: `Q${q} ${year}`, months: QUARTER_MONTHS[q - 1], shown: [], missing: [], change: null })
    if (isLogged(row) || row.current) g.shown.push({ row, prev: rows.slice(i + 1).find((r) => r.waist_cm != null)?.waist_cm ?? null })
    else g.missing.push(row)
  })
  for (const g of out) {
    const waists = g.shown.filter((w) => w.row.waist_cm != null)
    const first = waists[waists.length - 1]
    if (!first) continue
    const from = first.prev ?? (waists.length > 1 ? first.row.waist_cm : null)
    if (from != null) g.change = waists[0].row.waist_cm! - from
  }
  return out
}

type Props = {
  rows: WeekRow[]
  onPick: (week: number) => void
  /** The week being edited here, and its form: it opens right under the week. */
  editing: number | null
  form: ComponentChildren
  /** What happened to the week just saved, shown under it. */
  note?: { week: number; text: string } | null
  /** yyyy-mm: outline that month's weeks */
  month?: string
}

/** 26.12: the weeks by quarter, the waist as a bar, weight and body fat beside the dates. A tap opens the week's form in place. */
export function WeeksTimeline({ rows, onPick, editing, form, note, month }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const valid = month && /^\d{4}-\d{2}$/.test(month) ? month : null
  const hit = (r: WeekRow) => !!valid && r.week_start.startsWith(valid)
  const quarters = groupQuarters(rows)
  const visible = quarters.filter((g) => g.shown.length > 0)
  /** Open unless tapped: this quarter, the newest one with values, and those of the month asked for. */
  const newest = quarters.find((g) => g.shown.some((w) => isLogged(w.row)))?.id
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const isOpen = (g: Quarter) => toggled[g.id] ?? (g === quarters[0] || g.id === newest || g.shown.some((w) => hit(w.row)))
  const [adding, setAdding] = useState(false)
  const missing = quarters.filter((g) => g.missing.length > 0)

  useEffect(() => {
    if (!valid) return
    // Newest first, so the month's first week is the last hit.
    const hits = box.current?.querySelectorAll('.is-hit')
    const el = hits?.[hits.length - 1] as HTMLElement | undefined
    el?.scrollIntoView?.({ block: 'center' })
  }, [valid, rows.length])

  // The tapped week goes to the top of the screen, its form under it.
  useEffect(() => {
    if (editing != null) box.current?.querySelector('.is-editing')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [editing])

  // A past week that now has values has a card: close the picker and open its quarter.
  const editRow = editing == null ? undefined : rows.find((r) => r.week === editing)
  const addingRow = editRow && !isLogged(editRow) && !editRow.current ? editRow : null
  const pickMissing = (g: Quarter, week: number) => {
    setAdding(false)
    setToggled((t) => ({ ...t, [g.id]: true }))
    onPick(week)
  }

  return (
    <div class="tl" data-testid="timeline" ref={box}>
      <div class="tl__head">
        <h2 class="tl__title">Week by week</h2>
        {missing.length > 0 && (
          <button type="button" class="tl__add" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            {adding ? 'Close' : <><Icon name="plus" size={16} /> Add a past week</>}
          </button>
        )}
      </div>

      {adding && (
        <div class="tl__picker" role="group" aria-label="Past weeks without values">
          {missing.map((g) => (
            <div key={g.id} class="tl__pick">
              <h3>{g.name}</h3>
              <div class="tl__chips">
                {g.missing.map((r) => <button key={r.week} type="button" data-add={r.week} onClick={() => pickMissing(g, r.week)}>{rangeOf(r)}</button>)}
              </div>
            </div>
          ))}
        </div>
      )}
      {addingRow && <div class="tl__item is-editing">{form}</div>}

      {visible.map((g) => {
        const open = isOpen(g)
        const d = g.change == null ? null : fmtDelta(g.change)
        return (
          <section key={g.id} class="tl__quarter" aria-label={g.name}>
            <button type="button" class="tl__q" aria-expanded={open} data-quarter={g.id} onClick={() => setToggled({ ...toggled, [g.id]: !open })}>
              <span class="tl__qname">{g.name} <small>{g.months}</small></span>
              <span class="tl__qside">
                {d != null && <span class={d.startsWith('+') ? 'is-up' : d === '0' ? '' : 'is-down'}>{d === '0' ? 'waist same' : `waist ${d} cm`}</span>}
                <span class="tl__chev" aria-hidden="true" />
              </span>
            </button>
            {open && g.shown.map(({ row, prev }) => (
              <div key={row.week} class={`tl__item${row.week === editing ? ' is-editing' : ''}`}>
                <WeekCard row={row} prev={prev} rows={rows} hit={hit(row)} open={row.week === editing} onPick={onPick} />
                {row.week === editing && form}
                {row.week === note?.week && <p class="week-form__status" role="status">{note.text}</p>}
              </div>
            ))}
          </section>
        )
      })}
    </div>
  )
}

function WeekCard({ row: r, prev, rows, hit, open, onPick }: { row: WeekRow; prev: number | null; rows: WeekRow[]; hit: boolean; open: boolean; onPick: (week: number) => void }) {
  const common = { type: 'button' as const, 'data-week': r.week, 'aria-expanded': open, onClick: () => onPick(r.week) }
  const edit = <span class="tl__edit">{open ? 'Close' : <Icon name="edit" size={16} />}</span>
  if (!isLogged(r)) {
    return (
      <button {...common} class={`tl__empty${hit ? ' is-hit' : ''}`}>
        <span>{rangeOf(r)}<small>This week</small></span><span class="tl__log">{open ? 'Close' : 'Log it'}</span>
      </button>
    )
  }
  const cms = rows.flatMap((x) => (x.waist_cm == null ? [] : [x.waist_cm]))
  const lo = Math.min(...cms), hi = Math.max(...cms)
  const cm = r.waist_cm
  const d = cm != null && prev != null ? fmtDelta(cm - prev) : null
  return (
    <button {...common} class={`tl__week${hit ? ' is-hit' : ''}`}>
      <span class="tl__row"><span class="tl__day">{rangeOf(r)}</span>{edit}</span>
      {cm == null ? <span class="tl__none">No waist this week</span> : (
        <span class="tl__track">
          <span class={`tl__bar${d?.startsWith('+') ? ' tl__bar--up' : ''}`} style={{ width: `${Math.round(hi === lo ? 100 : 55 + ((cm - lo) / (hi - lo)) * 45)}%` }}>
            <b>{fmtValue('waist_cm', cm)} cm</b><span>{d == null ? 'start' : d === '0' ? 'same' : d}</span>
          </span>
        </span>
      )}
      {(r.weight_kg != null || r.body_fat != null) && (
        <span class="tl__side">
          {r.weight_kg != null && <span><b>{fmtValue('weight_kg', r.weight_kg)}</b> kg</span>}
          {r.body_fat != null && <span><b>{fmtValue('body_fat', r.body_fat)}</b> % fat</span>}
        </span>
      )}
    </button>
  )
}
