import { useEffect, useRef } from 'preact/hooks'
import type { Measures } from '../../health/measure'
import { fmtDate, fmtValue } from './format'

export type TableRow = Measures & { week: number; week_start: string; body_fat: number | null; status: 'done' | 'due' | 'late'; current: boolean }

const COLS: { key: keyof TableRow; label: string }[] = [
  { key: 'weight_kg', label: 'Kg' }, { key: 'waist_cm', label: 'Waist' }, { key: 'body_fat', label: 'BF %' },
  { key: 'neck_cm', label: 'Neck' }, { key: 'chest_cm', label: 'Chest' }, { key: 'bicep_cm', label: 'Bicep' },
  { key: 'hip_cm', label: 'Hip' }, { key: 'thigh_cm', label: 'Thigh' },
]

export function WeeksTable({ rows, onPick, month, start }: { rows: TableRow[]; onPick: (week: number) => void; month?: string; /** week 0 start (yyyy-mm-dd), when set */ start?: string | null }) {
  const tbody = useRef<HTMLTableSectionElement>(null)
  const valid = month && /^\d{4}-\d{2}$/.test(month) ? month : null
  useEffect(() => {
    if (!valid) return
    // Rows are newest first, so the month's first week is the last hit.
    const hits = tbody.current?.querySelectorAll('tr.is-hit')
    const el = hits?.[hits.length - 1] as HTMLElement | undefined
    el?.scrollIntoView?.({ block: 'center' })
  }, [valid, rows.length])
  return (
    <div class="weeks">
      <span class="weeks__title">All weeks{start ? ` since ${fmtDate(start)}` : ''} · swipe → · tap a week to edit or empty it</span>
      <div class="weeks__scroll">
        <table class="weeks__table">
          <thead>
            <tr>
              <th scope="col" class="l">Wk</th><th scope="col" class="l">Date</th>
              {COLS.map((c) => <th key={c.key} scope="col">{c.label}</th>)}
            </tr>
          </thead>
          <tbody ref={tbody}>
            {rows.map((r) => (
              <tr key={r.week} data-week={r.week} class={valid && r.week_start.startsWith(valid) ? 'is-hit' : undefined} onClick={() => onPick(r.week)}>
                <th scope="row" class="l">
                  <button type="button" class="weeks__pick" aria-label={`Edit week ${r.week}`}
                    onClick={(e) => { e.stopPropagation(); onPick(r.week) }}>{r.week}</button>
                </th>
                <td class="l">{fmtDate(r.week_start, true)}</td>
                {COLS.map((c) => {
                  const v = r[c.key] as number | null
                  return v == null
                    ? <td key={c.key} class="weeks__empty">empty</td>
                    : <td key={c.key}>{fmtValue(c.key, v)}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
