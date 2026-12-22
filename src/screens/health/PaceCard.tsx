import type { Week } from '../../data/measurements'
import type { Settings } from '../../data/settings'
import { waistPace, type Pace } from '../../health/pace'
import { longDay } from '../../lists/todos'
import { fmtDelta, fmtValue, round1 } from './format'
import './insights.css'

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const cmText = (v: number) => `${fmtValue('waist_cm', v)} cm`
/** "31 Dec 2027": the weekday is of no use this far away. */
const dayText = (iso: string) => longDay(iso).replace(/^[A-Z][a-z]{2} /, '')
const monthText = (iso: string) => dayText(iso).replace(/^\d+ /, '')
const isDay = (h: Pace['hit']): h is string => h != null && h !== 'flat'

function headline(p: Pace): string {
  const by = dayText(p.goal.day)
  if (p.status === 'reached') return `${cmText(p.goal.cm)} reached`
  if (p.status === 'early') return 'A date shows after 4 weeks of readings'
  if (p.status === 'flat') return 'No date yet: it is not falling'
  if (p.status === 'onTime') return `On time for ${by}`
  const weeks = Math.ceil(p.daysLate! / 7)
  return `${weeks} week${weeks === 1 ? '' : 's'} after your target, ${by}`
}

const W = 300, H = 150, TOP = 18, BOTTOM = 124

/** All readings as a line, then a dotted line at the average speed down to the goal. */
function Chart({ p }: { p: Pace }) {
  const end = isDay(p.hit) ? p.hit : p.status === 'reached' ? p.latest.day : p.goal.day
  const x0 = utc(p.first.day), x1 = Math.max(utc(end), utc(p.latest.day), x0 + 1)
  const cms = [...p.readings.map((r) => r.cm), p.goal.cm]
  const hi = Math.max(...cms), lo = Math.min(...cms)
  const x = (d: string) => 6 + ((utc(d) - x0) / (x1 - x0)) * (W - 12)
  const y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * (BOTTOM - TOP)
  const lx = x(p.latest.day), ly = y(p.latest.cm), right = lx > W * 0.7
  return (
    <svg class="pace__chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Waist from ${cmText(p.first.cm)} in ${monthText(p.first.day)} to ${cmText(p.latest.cm)} now${isDay(p.hit) ? `, predicted ${cmText(p.goal.cm)} in ${monthText(p.hit)}` : ''}`}>
      <line class="pace__goal" x1="6" x2={W - 6} y1={y(p.goal.cm)} y2={y(p.goal.cm)} />
      {isDay(p.hit) && <line class="pace__line" x1={lx} y1={ly} x2={x(p.hit)} y2={y(p.goal.cm)} />}
      <polyline class="pace__real" points={p.readings.map((r) => `${x(r.day).toFixed(1)},${y(r.cm).toFixed(1)}`).join(' ')} />
      <circle class="pace__dot" cx={lx} cy={ly} r="5" />
      {isDay(p.hit) && <circle class="pace__hit" cx={x(p.hit)} cy={y(p.goal.cm)} r="5" />}
      {p.readings.length > 1 && <text x={x(p.first.day) + 7} y={y(p.first.cm) + 4}>{fmtValue('waist_cm', p.first.cm)}</text>}
      <text x={right ? lx - 9 : lx + 9} y={Math.max(12, ly - 6)} text-anchor={right ? 'end' : 'start'}>{fmtValue('waist_cm', p.latest.cm)}</text>
      <text x="6" y={y(p.goal.cm) - 6}>{fmtValue('waist_cm', p.goal.cm)}</text>
      <text x="6" y={H - 4}>{monthText(p.first.day)}</text>
      {end !== p.first.day && <text x={W - 6} y={H - 4} text-anchor="end">{monthText(end)}</text>}
    </svg>
  )
}

/** 22.12: the waist so far and when the goal is hit at that speed. Shows nothing until a goal is set in settings. */
export function PaceCard({ weeks, settings, today }: { weeks: Week[]; settings: Settings; today: string }) {
  const p = waistPace(weeks, settings, today)
  if (!p) return null
  const tone = p.status === 'late' || p.status === 'flat' ? 'warn' : 'good'
  return (
    <div class="pace" data-testid="pace" data-status={p.status}>
      <div class="pace__top">
        <span>Waist<b>{cmText(p.latest.cm)}</b></span>
        {isDay(p.hit) && <span class="pace__plan">{cmText(p.goal.cm)} predicted<b>{monthText(p.hit)}</b></span>}
      </div>
      <Chart p={p} />
      <div class={`pace__status pace__status--${tone}`} data-testid="pace-status">
        <b>{headline(p)}</b>
        {p.average != null && p.status !== 'reached' && <span>At your average since {monthText(p.first.day)}: {fmtDelta(p.average)} cm a week</span>}
      </div>
      {p.recent != null && p.status !== 'reached' && <div class="pace__row" data-testid="pace-recent"><span>Last 12 weeks</span><b>{fmtDelta(p.recent)} cm a week</b></div>}
      {p.needed != null && <div class="pace__row"><span>Needed for {dayText(p.goal.day)}</span><b>−{(Math.ceil(p.needed * 10) / 10).toFixed(1)} cm a week</b></div>}
      {p.step != null && <div class="pace__row"><span>Next step: {cmText(p.step)}</span><b>{cmText(round1(p.latest.cm - p.step))} to go</b></div>}
    </div>
  )
}
