import type { Week } from '../../data/measurements'
import type { Settings } from '../../data/settings'
import { waistPace, type Pace } from '../../health/pace'
import { longDay } from '../../lists/todos'
import { fmtValue, round1 } from './format'
import './insights.css'

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const cmText = (v: number) => `${fmtValue('waist_cm', v)} cm`
/** "31 Dec 2027": the weekday is of no use this far ahead. */
const dayText = (iso: string) => longDay(iso).replace(/^[A-Z][a-z]{2} /, '')
const monthText = (iso: string) => dayText(iso).replace(/^\d+ /, '')

function headline(p: Pace): string {
  if (p.status === 'reached') return `${cmText(p.goal.cm)} reached`
  if (p.status === 'over') return `${cmText(round1(p.latest.cm - p.goal.cm))} to go, the date has passed`
  if (p.status === 'on') return 'On pace'
  return `${cmText(Math.abs(p.gap))} ${p.status === 'behind' ? 'behind' : 'ahead of'} the pace`
}

const W = 300, H = 128, TOP = 16, BOTTOM = 106

/** The dotted line from the first reading to the goal, with the real readings on top. */
function Chart({ p }: { p: Pace }) {
  const x0 = utc(p.readings[0].day), x1 = Math.max(utc(p.goal.day), utc(p.latest.day))
  const all = [...p.readings.map((r) => r.cm), p.goal.cm]
  const hi = Math.max(...all), lo = Math.min(...all)
  const x = (d: string) => 6 + ((utc(d) - x0) / (x1 - x0)) * (W - 12)
  const y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * (BOTTOM - TOP)
  const lx = x(p.latest.day), ly = y(p.latest.cm)
  return (
    <svg class="pace__chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Waist ${cmText(p.latest.cm)}, line to ${cmText(p.goal.cm)} by ${dayText(p.goal.day)}`}>
      <line class="pace__line" x1={x(p.start.day)} y1={y(p.start.cm)} x2={x(p.goal.day)} y2={y(p.goal.cm)} />
      <polyline class="pace__real" points={p.readings.map((r) => `${x(r.day).toFixed(1)},${y(r.cm).toFixed(1)}`).join(' ')} />
      <circle class="pace__dot" cx={lx} cy={ly} r="5" />
      <text x={lx > W * 0.7 ? lx - 9 : lx + 9} y={Math.max(12, ly - 6)} text-anchor={lx > W * 0.7 ? 'end' : 'start'}>{fmtValue('waist_cm', p.latest.cm)}</text>
      <text x={W - 6} y={y(p.goal.cm) - 10} text-anchor="end">{fmtValue('waist_cm', p.goal.cm)}</text>
      <text x="6" y={H - 4}>{monthText(p.readings[0].day)}</text>
      <text x={W - 6} y={H - 4} text-anchor="end">{monthText(p.goal.day)}</text>
    </svg>
  )
}

/** 22.12: is the waist on time for the milestone? Shows nothing until a milestone is set in settings. */
export function PaceCard({ weeks, settings, today }: { weeks: Week[]; settings: Settings; today: string }) {
  const p = waistPace(weeks, settings, today)
  if (!p) return null
  const tone = p.status === 'behind' || p.status === 'over' ? 'warn' : 'good'
  return (
    <div class="pace" data-testid="pace" data-status={p.status}>
      <div class="pace__top">
        <span>Waist<b>{cmText(p.latest.cm)}</b></span>
        <span class="pace__plan">Planned<b>{cmText(p.planned)}</b></span>
      </div>
      <Chart p={p} />
      <div class={`pace__status pace__status--${tone}`} data-testid="pace-status">
        <b>{headline(p)}</b>
        {p.perWeek != null && <span>{(Math.ceil(p.perWeek * 10) / 10).toFixed(1)} cm a week gets you to {cmText(p.goal.cm)} by {dayText(p.goal.day)}</span>}
      </div>
      {p.step != null && <div class="pace__row"><span>Next step: {cmText(p.step)}</span><b>{cmText(round1(p.latest.cm - p.step))} to go</b></div>}
      {p.arrival != null && (
        <div class="pace__row" data-testid="pace-arrival">
          <span>At your speed, last 12 weeks</span><b>{p.arrival === 'flat' ? 'Not falling' : monthText(p.arrival)}</b>
        </div>
      )}
    </div>
  )
}
