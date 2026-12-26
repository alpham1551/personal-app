import { useState } from 'preact/hooks'
import { saveWeek } from '../../data/measurements'
import { bodyFat, MEASURE_KEYS, type Measures } from '../../health/measure'
import { fmtValue } from './format'

export const FIELD_LABELS: Record<keyof Measures, string> = {
  weight_kg: 'Weight (kg)', neck_cm: 'Neck (cm)', chest_cm: 'Chest (cm)', bicep_cm: 'Bicep (cm)',
  waist_cm: 'Waist (cm)', hip_cm: 'Hip (cm)', thigh_cm: 'Thigh (cm)',
}

type Parsed = number | null | 'invalid'
export function parseInput(s: string): Parsed {
  const t = s.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n > 0 ? n : 'invalid'
}

type Props = { week: number; weekStart: string; /** its first and last day, as shown */ range: string; initial: Measures; onSaved: (m: Measures, r: 'saved' | 'queued') => void; /** from settings; null = body fat cannot be worked out */ heightCm: number | null }

export function WeekForm({ week, weekStart, range, initial, onSaved, heightCm }: Props) {
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(MEASURE_KEYS.map((k) => [k, initial[k] == null ? '' : String(initial[k])])))
  const [status, setStatus] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [busy, setBusy] = useState(false)

  const parsed = Object.fromEntries(MEASURE_KEYS.map((k) => [k, parseInput(vals[k])])) as Record<keyof Measures, Parsed>
  const num = (k: keyof Measures) => (typeof parsed[k] === 'number' ? (parsed[k] as number) : null)
  const bf = bodyFat(num('neck_cm'), num('waist_cm'), heightCm)

  async function onSubmit(e: Event) {
    e.preventDefault()
    setStatus(''); setError('')
    const bad = MEASURE_KEYS.filter((k) => parsed[k] === 'invalid')
    if (bad.length) { setError(bad.map((k) => `${FIELD_LABELS[k]}: not a number`).join('\n')); return }
    const m = Object.fromEntries(MEASURE_KEYS.map((k) => [k, num(k)])) as Measures
    if (MEASURE_KEYS.every((k) => m[k] == null && initial[k] == null)) { setError('Enter at least one number'); return }
    setBusy(true)
    try {
      const r = await saveWeek(week, weekStart, m)
      setStatus(r === 'saved' ? 'Saved' : 'Saved offline · will sync')
      onSaved(m, r)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form class="week-form" onSubmit={onSubmit} aria-labelledby="week-form-title">
      <h3 id="week-form-title" class="week-form__title">{range}</h3>
      <div class="week-form__grid">
        {MEASURE_KEYS.map((k) => (
          <label key={k} class="week-form__field">
            {FIELD_LABELS[k]}
            <input type="text" inputMode="decimal" autocomplete="off" value={vals[k]}
              onInput={(e) => setVals({ ...vals, [k]: (e.target as HTMLInputElement).value })} />
          </label>
        ))}
      </div>
      <div class="week-form__bf">
        <span>{heightCm == null ? 'Body fat needs your height (settings)' : `Body fat, live (Navy, ${heightCm} cm)`}</span>
        <span class="week-form__bf-value" data-testid="live-bf">{bf == null ? '–' : `${fmtValue('body_fat', bf)}%`}</span>
      </div>
      <button type="submit" class="btn-primary" disabled={busy}>Save</button>
      {status && <p class="week-form__status" role="status">{status}</p>}
      {error && <p class="alert" role="alert">{error}</p>}
    </form>
  )
}
