import type { Settings } from '../../data/settings'
import { fmtDelta, fmtValue, round1, shortDay } from './format'
import { isLogged, type WeekRow } from './WeeksTimeline'

type Key = 'waist_cm' | 'weight_kg' | 'body_fat'
const REST = [['neck_cm', 'Neck'], ['chest_cm', 'Chest'], ['bicep_cm', 'Bicep'], ['hip_cm', 'Hip'], ['thigh_cm', 'Thigh']] as const

/** For all three, lower is better. */
export function trendOf(latest: number, prev: number): 'better' | 'worse' | 'same' {
  const d = round1(latest) - round1(prev)
  return Math.abs(d) < 1e-9 ? 'same' : d < 0 ? 'better' : 'worse'
}

/** Each measurement's own newest reading, the one before it and the first one: weeks may be skipped or half filled. */
function readings(rows: WeekRow[], key: Key) {
  const r = rows.flatMap((x) => (x[key] == null ? [] : [{ week: x.week, day: x.week_start, v: x[key] as number }]))
  return { all: r, latest: r[0], prev: r[1], first: r.length > 2 ? r[r.length - 1] : undefined }
}
type Readings = ReturnType<typeof readings>

const W = 318, H = 90
function Line({ all }: { all: Readings['all'] }) {
  const old = all[all.length - 1], now = all[0]
  const vs = all.map((r) => r.v), hi = Math.max(...vs), lo = Math.min(...vs)
  const x = (w: number) => 6 + ((w - old.week) / (now.week - old.week || 1)) * (W - 12)
  const y = (v: number) => 7 + ((hi - v) / (hi - lo || 1)) * (H - 14)
  return (
    <svg class="top__line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Waist from ${fmtValue('waist_cm', old.v)} to ${fmtValue('waist_cm', now.v)} cm`}>
      <polyline points={[...all].reverse().map((r) => `${x(r.week).toFixed(1)},${y(r.v).toFixed(1)}`).join(' ')} />
      <circle cx={x(now.week)} cy={y(now.v)} r="6" />
    </svg>
  )
}

/** 26.12: waist first and big, then weight and body fat; the other five in one quiet row. */
export function TopCards({ rows, settings: s, today }: { rows: WeekRow[]; settings: Settings; today: string }) {
  const newest = rows.find(isLogged)
  if (!newest) return <p class="soon">No measurements yet</p>
  const day = (iso: string) => shortDay(iso, today)
  const since = (r: Readings) => (r.prev ? `${fmtDelta(r.latest.v - r.prev.v)} since ${day(r.prev.day)}` : '')
  const trend = (r: Readings) => (r.prev ? trendOf(r.latest.v, r.prev.v) : 'same')
  const waist = readings(rows, 'waist_cm')
  const target = s.waist_pace_cm ?? s.waist_goal_cm
  const start = waist.all[waist.all.length - 1]?.v
  const small = (key: Key, name: string, unit: string) => {
    const r = readings(rows, key)
    return (
      <div class="top__card" data-testid={`top-${key}`} data-trend={r.latest ? trend(r) : 'same'}>
        <span class="top__name">{name}</span>
        {r.latest ? <span class="top__value">{fmtValue(key, r.latest.v)}<small>{unit}</small></span> : <span class="top__value">–</span>}
        {r.prev && <span class="top__since">{since(r)}</span>}
        {r.first && <span class="top__start">{fmtDelta(r.latest.v - r.first.v)} since start</span>}
      </div>
    )
  }
  return (
    <div class="top">
      <div class="top__head"><h2 class="tl__title">Your numbers</h2><span>Week of {day(newest.week_start)}</span></div>
      {waist.latest && (
        <div class="top__hero" data-testid="top-waist_cm" data-trend={trend(waist)}>
          <div class="top__row"><span class="top__name">Waist</span>{waist.prev && <span class="top__chip">{since(waist)}</span>}</div>
          <span class="top__big">{fmtValue('waist_cm', waist.latest.v)}<small>cm</small></span>
          {waist.all.length > 1 && <Line all={waist.all} />}
          {target != null && start != null && start > target && (
            <div class="top__goal" data-testid="top-goal">
              <div class="top__track"><div style={{ width: `${Math.round(Math.min(1, Math.max(0, (start - waist.latest.v) / (start - target))) * 100)}%` }} /></div>
              <div class="top__row">
                <span>{fmtValue('waist_cm', Math.abs(start - waist.latest.v))} cm {waist.latest.v > start ? 'up' : 'down'}</span>
                <span>{waist.latest.v <= target ? `${fmtValue('waist_cm', target)} cm reached` : `${fmtValue('waist_cm', waist.latest.v - target)} cm to ${fmtValue('waist_cm', target)}`}</span>
              </div>
            </div>
          )}
        </div>
      )}
      <div class="top__pair">{small('weight_kg', 'Weight', 'kg')}{small('body_fat', 'Body fat', '%')}</div>
      <div class="top__rest" data-testid="top-rest">
        {REST.map(([k, name]) => <span key={k}><b>{fmtValue(k, rows.find((r) => r[k] != null)?.[k] ?? null) || '–'}</b>{name}</span>)}
      </div>
    </div>
  )
}
