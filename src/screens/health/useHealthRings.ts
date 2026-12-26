import { CHECKINS_CHANGED, getDay, peekDay } from '../../data/checkins'
import { listWeeks, peekWeeks, WEEKS_CHANGED } from '../../data/measurements'
import { loadSettings, peekSettings, SETTINGS_CHANGED } from '../../data/settings'
import { useEnergyItems } from '../../data/useEnergyItems'
import { useSaved } from '../../data/useSaved'
import { listWorkouts, peekWorkouts, WORKOUTS_CHANGED } from '../../data/workouts'
import { iconOf } from '../../health/checkIcons'
import { energyDay } from '../../health/checks'
import { hobbyDay } from '../../health/hobbies'
import { bucharestDate, filledThisWeek, MEASURE_KEYS } from '../../health/measure'
import { weekState, weekTarget, workoutDays } from '../../health/workouts'
import type { HealthRing } from './HealthRings'

/** The four Health circles, with the same numbers as Today. Never waited for: … until a number is known; errors are shown by the open section. */
export function useHealthRings(now: Date): HealthRing[] {
  const today = bucharestDate(now)
  const day = useSaved(() => peekDay(today), () => getDay(today), today, [CHECKINS_CHANGED]).data
  const workouts = useSaved(peekWorkouts, () => listWorkouts(today), today, [WORKOUTS_CHANGED]).data
  const weeks = useSaved(peekWeeks, listWeeks, today, [WEEKS_CHANGED]).data
  const s = useSaved(peekSettings, loadSettings, 'settings', [SETTINGS_CHANGED]).data ?? peekSettings()
  const { items } = useEnergyItems(today)

  const energy = day && energyDay(day, today, now, workoutDays(workouts ?? []), items).share
  const target = weekTarget(s)
  const worked = workouts && weekState(workouts, today, target).count
  const hobbies = items.find((i) => i.auto === 'hobbies')
  const hob = day && hobbyDay(day, today, hobbies?.hobbies ?? [])
  const filled = weeks && filledThisWeek(weeks, s.measure_start, now)
  return [
    { id: 'energy', label: 'Life energy', icon: 'energy', share: energy ?? 0, sub: energy == null ? '…' : `${Math.round(energy * 100)}% done` },
    { id: 'workouts', label: 'Workouts', icon: 'dumbbell', share: (worked ?? 0) / target, sub: worked == null ? '…' : `${worked} of ${target}` },
    { id: 'hobbies', label: 'Hobbies', icon: iconOf(hobbies?.icon ?? 'sparkle'), share: hob?.of ? hob.done / hob.of : 0, sub: !hob ? '…' : hob.of ? `${hob.done} of ${hob.of}` : 'none yet' },
    { id: 'measurements', label: 'Measurements', icon: 'ruler', share: (filled ?? 0) / MEASURE_KEYS.length, sub: filled == null ? '…' : `${filled} of ${MEASURE_KEYS.length}` },
  ]
}
