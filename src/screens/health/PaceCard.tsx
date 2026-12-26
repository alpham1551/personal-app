import type { Week } from '../../data/measurements'
import type { Settings } from '../../data/settings'
import { waistPace, type Pace } from '../../health/pace'
import { longDay } from '../../lists/todos'
import { fmtDelta, fmtValue, round1 } from './format'
import './insights.css'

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

/** 22.12: when the goal is hit at the speed so far. 26.12: the waist and its line are on the big card above it. Shows nothing until a goal is set in settings. */
export function PaceCard({ weeks, settings, today }: { weeks: Week[]; settings: Settings; today: string }) {
  const p = waistPace(weeks, settings, today)
  if (!p) return null
  const tone = p.status === 'late' || p.status === 'flat' ? 'warn' : 'good'
  return (
    <div class="pace" data-testid="pace" data-status={p.status}>
      <div class="pace__top">
        <span>{cmText(p.goal.cm)} predicted<b>{isDay(p.hit) ? monthText(p.hit) : p.status === 'reached' ? 'Reached' : 'No date yet'}</b></span>
      </div>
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
