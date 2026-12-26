import { useEffect, useRef, useState } from 'preact/hooks'
import { parseRoute } from '../../router'
import { useNow } from '../../ui/useNow'
import { bucharestDate } from '../../health/measure'
import { Tabs } from '../../ui/Tabs'
import { CalorieCard } from '../calories/CalorieCard'
import { CalorieSheet } from '../calories/CalorieSheet'
import { LifeEnergy } from './LifeEnergy'
import { Hobbies } from './Hobbies'
import { Measurements } from './Measurements'
import { Workouts } from './Workouts'
import { RoutineEditor } from './RoutineEditor'
import { SessionLog } from './SessionLog'

export type HealthTab = 'energy' | 'workouts' | 'hobbies' | 'measurements'

const TABS: { id: HealthTab; label: string }[] = [
  { id: 'energy', label: 'Life energy' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'hobbies', label: 'Hobbies' },
  { id: 'measurements', label: 'Measurements' },
]

const isTab = (t: string | undefined): t is HealthTab => TABS.some((x) => x.id === t)
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

type Props = { tab?: string; params?: Record<string, string> }

/** `tab` comes from the route: energy (default), workouts, hobbies, measurements, or calories = energy with the sheet open. */
export function Health({ tab: routeTab, params = {} }: Props = {}) {
  const [tab, setTab] = useState<HealthTab>(isTab(routeTab) ? routeTab : 'energy')
  const [calOpen, setCalOpen] = useState(routeTab === 'calories')
  const cardWrap = useRef<HTMLDivElement>(null)
  const today = bucharestDate(useNow())
  const sheetDay = routeTab === 'calories' && params.day && ISO_DAY.test(params.day) && params.day <= today ? params.day : today
  // The address follows a tapped tab, so a link to the tab first opened (Hobbies, Workout in Life energy) still works.
  const openTab = (id: HealthTab) => { setTab(id); history.replaceState(null, '', `#/health/${id}`) }
  useEffect(() => {
    const onHash = () => { const to = parseRoute(location.hash); if (to.route === 'health' && isTab(to.tab)) setTab(to.tab) }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  const closeCal = () => {
    setCalOpen(false)
    // Leave the calories link so a reload doesn't reopen the sheet (replaceState fires no hashchange).
    if (location.hash.startsWith('#/health/calories')) history.replaceState(null, '', '#/health/energy')
    // Focus goes back to the card that opened the sheet.
    setTimeout(() => cardWrap.current?.querySelector('button')?.focus(), 0)
  }
  // A routine being edited or a workout being logged takes the whole screen (prototype v3 Routine, Session).
  if (routeTab === 'workouts' && params.session) return <SessionLog id={params.session} />
  if (routeTab === 'workouts' && params.routine) return <RoutineEditor id={params.routine} />
  return (
    <main class="screen health">
      <h1 class="screen__title">Health<span class="screen__cursor">_</span></h1>
      <Tabs items={TABS} current={tab} onChange={(id) => openTab(id as HealthTab)} />
      <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} class="health__panel">
        {tab === 'energy' && <LifeEnergy />}
        {tab === 'workouts' && <Workouts />}
        {tab === 'hobbies' && <Hobbies />}
        {tab === 'measurements' && <Measurements log={params.log === '1'} month={params.month} />}
      </section>
      {/* 22.12: docked right above the bottom bar, as on Today. */}
      <div ref={cardWrap} class="cal-dock"><CalorieCard day={today} onOpen={() => setCalOpen(true)} /></div>
      <CalorieSheet day={sheetDay} open={calOpen} onClose={closeCal} />
    </main>
  )
}
