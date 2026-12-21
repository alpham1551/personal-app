import { MONTHS } from '../friends/friends'

// 20.12: day / month / year dropdowns in place of the phone's own date picker, which follows the
// browser language and showed month first. Order is always day, month, year.

export type Parts = { d: number | null; m: number | null; y: number | null }

const pad = (n: number) => String(n).padStart(2, '0')
export const daysIn = (m: number, y: number | null) => new Date(Date.UTC(y ?? 2024, m, 0)).getUTCDate() // 2024: 29 Feb allowed without a year

export function toParts(iso: string): Parts {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : { d: null, m: null, y: null }
}
export const toIso = (p: Parts): string => (p.d && p.m && p.y ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : '')

/** A day past the month's end becomes its last day (31 Apr → 30 Apr). */
export function clamp(p: Parts): Parts {
  if (!p.d || !p.m) return p
  return { ...p, d: Math.min(p.d, daysIn(p.m, p.y)) }
}

type Props = {
  value: Parts
  onChange: (p: Parts) => void
  /** Years offered, oldest first. */
  years: number[]
  /** Birthdays: the year may stay empty ("—"). */
  yearOptional?: boolean
  /** Names the three selects: "<label> day", "<label> month", "<label> year". */
  label: string
}

export function DatePicker({ value, onChange, years, yearOptional, label }: Props) {
  const set = (k: keyof Parts) => (e: Event) => {
    const raw = (e.target as HTMLSelectElement).value
    onChange(clamp({ ...value, [k]: raw === '' ? null : Number(raw) }))
  }
  const ys = value.y && !years.includes(value.y) ? [...years, value.y].sort((a, b) => a - b) : years
  const max = value.m ? daysIn(value.m, value.y) : 31
  return (
    <div class="dmy" role="group" aria-label={label}>
      <select class="dd" aria-label={`${label} day`} value={value.d ?? ''} onChange={set('d')}>
        <option value="">Day</option>
        {Array.from({ length: max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select>
      <select class="dd" aria-label={`${label} month`} value={value.m ?? ''} onChange={set('m')}>
        <option value="">Month</option>
        {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
      </select>
      <select class="dd" aria-label={`${label} year`} value={value.y ?? ''} onChange={set('y')}>
        <option value="">{yearOptional ? 'Year —' : 'Year'}</option>
        {ys.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  )
}

/** Years from `from` to `to`, oldest first. */
export const yearRange = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i)
