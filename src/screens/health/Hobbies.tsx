import './energy.css'
import './hobbies.css'
import { useState } from 'preact/hooks'
import { listDays, peekDay, setCheck } from '../../data/checkins'
import { HOBBIES_CHANGED, listHobbies, peekHobbies, type Hobby } from '../../data/hobbies'
import { useSaved } from '../../data/useSaved'
import { iconOf } from '../../health/checkIcons'
import { EMPTY_DAY, type DayChecks } from '../../health/checks'
import { hobbiesOn, hobbyDay } from '../../health/hobbies'
import { bucharestDate } from '../../health/measure'
import { longDate, type CellState } from '../../ui/HistoryChart'
import { HistoryGrid } from '../../ui/HistoryGrid'
import { addDays, daysOf, weekdayIdx } from '../../ui/historyPeriod'
import { Icon } from '../../ui/icons'
import { SectionLabel } from '../../ui/SectionLabel'
import { useNow } from '../../ui/useNow'
import { HobbySheet } from './HobbySheet'

type Days = Record<string, DayChecks>
const WD3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const STAT_DAYS = 30
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Every day of a range, the ones with nothing saved included. */
const filled = (from: string, to: string, days: Days): Days =>
  Object.fromEntries(daysOf({ start: from, end: to, title: '' }).map((d) => [d, days[d] ?? EMPTY_DAY]))

/** "3 this week · 11 in 30d · last Thu" (last = before today, within the 30 days). */
function statLine(h: Hobby, days: Days, today: string): string {
  const on = Object.keys(days).filter((d) => days[d][h.id] === true).sort()
  const monday = addDays(today, -weekdayIdx(today))
  const parts = [`${on.filter((d) => d >= monday).length} this week`, `${on.length} in ${STAT_DAYS}d`]
  const last = on.at(-1)
  if (last && last !== today) parts.push(`last ${last > addDays(today, -7) ? WD3[weekdayIdx(last)] : longDate(last).slice(4, -5)}`)
  return parts.join(' · ')
}

/** The hobbies practised each day. All of them = done, at least 40% = half done: that is the Hobbies check of Life energy. */
export function Hobbies({ now: nowProp }: { now?: Date } = {}) {
  const today = bucharestDate(useNow(nowProp))
  const from = addDays(today, 1 - STAT_DAYS)
  const hobbiesS = useSaved(peekHobbies, listHobbies, today, [HOBBIES_CHANGED])
  const daysS = useSaved<Days>(
    () => peekDay(today) && Object.fromEntries(daysOf({ start: from, end: today, title: '' }).map((d) => [d, peekDay(d) ?? EMPTY_DAY])),
    async () => filled(from, today, await listDays(from, today)),
    today,
  )
  const [older, setOlder] = useState<Days>({})
  /** The add / edit pop-up: undefined = closed, null = a new hobby. */
  const [sheet, setSheet] = useState<Hobby | null | undefined>(undefined)
  const [saveError, setSaveError] = useState('')
  const [histError, setHistError] = useState('')
  const [status, setStatus] = useState('')

  const hobbies = hobbiesS.data, recent = daysS.data
  const error = saveError || hobbiesS.error || daysS.error
  if (!hobbies || !recent) return error ? <p class="alert" role="alert">{error}</p> : <p class="soon">Loading…</p>

  const days = { ...older, ...recent }
  const day = days[today] ?? EMPTY_DAY
  const active = hobbiesOn(hobbies, today)
  const now = hobbyDay(day, today, hobbies)

  const setDone = (id: string, done: boolean) => daysS.set((cur) => cur && { ...cur, [today]: { ...(cur[today] ?? EMPTY_DAY), [id]: done } })
  async function toggle(id: string) {
    const next = !day[id]
    setDone(id, next)
    setStatus(''); setSaveError('')
    try {
      setStatus(await setCheck(today, id, next) === 'queued' ? 'Saved offline · will sync' : '')
    } catch (e) {
      setDone(id, !next)
      setSaveError(messageOf(e))
    }
  }

  function loadRange(start: string, end: string) {
    const to = end < today ? end : today
    listDays(start, to).then((d) => { setHistError(''); setOlder((cur) => ({ ...cur, ...filled(start, to, d) })) }, (e) => setHistError(messageOf(e)))
  }
  const cell = (d: string, f: string): CellState => {
    const on = hobbiesOn(hobbies, d)
    if (!days[d] || !on.length) return 'none'
    if (f === 'all') return ({ 0: 'miss', 0.5: 'half', 1: 'done' } as const)[hobbyDay(days[d], d, hobbies).part]
    return !on.some((h) => h.id === f) ? 'none' : days[d][f] ? 'done' : 'miss'
  }
  const detail = (d: string) => {
    const on = days[d] ? hobbiesOn(hobbies, d) : []
    return (
      <>
        <span class="hist__dayhead">{longDate(d)}{on.length ? ` · ${hobbyDay(days[d], d, hobbies).done} of ${on.length}` : ''}</span>
        <span class="hist__items">
          {!on.length ? <span class="is-off">No data</span> : on.map((h) => (
            <span key={h.id} class={days[d][h.id] ? '' : 'is-off'}>{days[d][h.id] ? <Icon name="check" size={14} /> : '–'} {h.title}</span>
          ))}
        </span>
      </>
    )
  }

  return (
    <div class="hob">
      <div class="hob__head" data-testid="hobby-head">
        <span class="hob__count">{active.length ? `${now.done} of ${now.of} today` : 'No hobbies yet'}</span>
        {active.length > 0 && <span class={`hob__state hob__state--${now.part === 1 ? 'done' : now.part ? 'half' : 'open'}`}>{now.part === 1 ? 'Done' : now.part ? 'Half done' : 'Not done'}</span>}
      </div>
      {status && <p class="week-form__status" role="status">{status}</p>}
      {error && <p class="alert" role="alert">{error}</p>}

      {active.length > 0 && (
        <div class="then" data-testid="hobbies">
          {active.map((h) => {
            const done = day[h.id] === true
            return (
              <div key={h.id} class="then__row" data-hobby={h.id}>
                <button type="button" class="then__link hob__edit" aria-label={`Edit ${h.title}`} aria-describedby={`hob-${h.id}`} onClick={() => setSheet(h)}>
                  <span class={`icon-box${done ? ' hob__icon--done' : ''}`} aria-hidden="true"><Icon name={iconOf(h.icon)} size={20} /></span>
                  <span class="hob__text">
                    <span class="then__title">{h.title}</span>
                    <span class="hob__stats" id={`hob-${h.id}`}>{statLine(h, recent, today)}</span>
                  </span>
                </button>
                <button type="button" class="tick" aria-pressed={done ? 'true' : 'false'}
                  aria-label={done ? `Untick ${h.title}` : `Mark ${h.title} done`} onClick={() => toggle(h.id)}>
                  <span class={`tick__box${done ? ' is-on' : ''}`}>{done && <Icon name="check" size={22} color="#0B0C0C" />}</span>
                </button>
              </div>
            )
          })}
        </div>
      )}
      <button type="button" class="energy__add" onClick={() => setSheet(null)}>+ Add</button>
      {sheet !== undefined && (
        <HobbySheet hobby={sheet} today={today} onClose={() => setSheet(undefined)}
          onSaved={(queued) => { setSheet(undefined); setStatus(queued ? 'Saved offline · will sync' : '') }} />
      )}

      {hobbies.length > 0 && (
        <>
          <SectionLabel text="History" />
          {histError && <p class="alert" role="alert">{histError}</p>}
          <HistoryGrid today={today} first={hobbies.reduce((m, h) => (h.added_on < m ? h.added_on : m), today)}
            filters={[{ value: 'all', label: 'All hobbies' }, ...hobbies.map((h) => ({ value: h.id, label: h.removed_on ? `${h.title} · removed` : h.title }))]}
            cell={cell} detail={detail} halfOn="all" onRange={loadRange} />
        </>
      )}
    </div>
  )
}
