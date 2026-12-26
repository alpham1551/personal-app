import { allItems, DEFAULT_ITEMS, daysSinceWorkout, F3_LIVE, itemsOn, EMPTY_DAY, energyDay, mergeItems, pastEnergy, timedStatus, zoneOf, type DayChecks, type ItemRow } from './checks'
import { bucharestTime } from './measure'

const at = (day: string, hhmm: string) => bucharestTime(day, hhmm)
const all = (v: boolean): DayChecks => ({ movement: v, shower: v, meditation: v, sunlight: v, parents: v, friend: v, recharge: v })
const MON = '2026-12-21', THU = '2026-12-24'

// Made-up times, saved as overrides of the built-in items (as a user would in energy_item).
const TIMES: Record<string, string> = { shower: '08:00', meditation: '11:00', sunlight: '15:00', parents: '21:00', friend: '21:00', recharge: '19:30', workout: '18:00' }
const baseRows = (added_on = '2000-01-01'): ItemRow[] => DEFAULT_ITEMS.map((d) => ({ id: d.id, title: d.title, label: d.label, icon: d.icon, deadline: TIMES[d.id], added_on, removed_on: null }))
const DEFS = mergeItems(baseRows())

describe('Life energy model (F3)', () => {
  test('neutral built-ins: one time for all, built-in order', () => {
    expect(itemsOn(DEFAULT_ITEMS, THU).map((c) => c.id)).toEqual(['shower', 'meditation', 'sunlight', 'parents', 'friend', 'recharge', 'workout'])
    expect(new Set(DEFAULT_ITEMS.map((d) => d.deadline)).size).toBe(1)
  })

  test('saved times order the built-in 7; an override keeps the built-in from date, whatever its added_on', () => {
    expect(itemsOn(DEFS, THU).map((c) => [c.id, c.deadline])).toEqual([
      ['shower', '08:00'], ['meditation', '11:00'], ['sunlight', '15:00'], ['workout', '18:00'], ['recharge', '19:30'], ['parents', '21:00'], ['friend', '21:00'],
    ])
    const late = mergeItems(baseRows(THU))
    expect(late.find((d) => d.id === 'shower')!.from).toBe(F3_LIVE)
    expect(late.find((d) => d.id === 'sunlight')!.from).toBeNull()
  })

  test('timed status: calm, soon (2 h before), late, done', () => {
    expect(timedStatus(false, MON, '19:00', at(MON, '10:00'))).toBe('calm')
    expect(timedStatus(false, MON, '19:00', at(MON, '17:30'))).toBe('soon')
    expect(timedStatus(false, MON, '19:00', at(MON, '19:01'))).toBe('late')
    expect(timedStatus(true, MON, '19:00', at(MON, '23:00'))).toBe('done')
  })

  test('days since the last workout; none ever counts from 19.12.2026', () => {
    expect(daysSinceWorkout(THU, new Set([THU]))).toBe(0)
    expect(daysSinceWorkout(THU, new Set([MON]))).toBe(3)
    expect(daysSinceWorkout(THU, new Set([MON, '2026-12-30']))).toBe(3) // a later day does not count
    expect(daysSinceWorkout('2026-12-21', new Set())).toBe(2)
    expect(daysSinceWorkout('2026-12-22', new Set())).toBe(3)
  })

  test('the spec example: last workout Monday → Tue and Wed off; Thursday it counts and turns late after its time', () => {
    const w = new Set([MON])
    const st = (day: string, t: string) => energyDay(EMPTY_DAY, day, at(day, t), w, DEFS).items.find((i) => i.id === 'workout')!.state
    expect(st(MON, '10:00')).toBe('done')
    expect(st('2026-12-22', '20:00')).toBe('rest')
    expect(st('2026-12-23', '20:00')).toBe('rest')
    expect(st(THU, '10:00')).toBe('calm')
    expect(st(THU, '18:01')).toBe('late')
  })

  test('quota: 6 ticks + a workout yesterday = 100%; 6 ticks + no workout for 3 days = 6/7', () => {
    expect(energyDay(all(true), THU, at(THU, '20:00'), new Set(['2026-12-23'])).share).toBe(1)
    const e = energyDay(all(true), THU, at(THU, '10:00'), new Set([MON]))
    expect(e.share).toBeCloseTo(6 / 7)
  })

  test('Workout is never done by the Movement tick from F3 on', () => {
    const e = energyDay({ ...EMPTY_DAY, movement: true }, THU, at(THU, '10:00'), new Set([MON]))
    expect(e.items.find((i) => i.id === 'workout')!.state).not.toBe('done')
  })

  test('zone (26.12): 80% or more good, over 50% warn, else late; today is open until it passes 50%', () => {
    expect([1, 0.8, 4 / 5, 0.79, 0.51, 0.5, 0].map((s) => zoneOf(s, true))).toEqual(['good', 'good', 'good', 'warn', 'warn', 'late', 'late'])
    expect([1, 0.8, 0.79, 0.5, 0].map((s) => zoneOf(s, false))).toEqual(['good', 'good', 'warn', 'open', 'open'])
    // Late checks no longer decide: 1 of 7 done and the rest late is still open today, red once the day is over.
    const w = new Set([THU])
    expect(energyDay(EMPTY_DAY, THU, at(THU, '23:00'), w, DEFS).zone).toBe('open')
    expect(pastEnergy(EMPTY_DAY, THU, w, DEFS).zone).toBe('late')
    expect(pastEnergy(EMPTY_DAY, THU, new Set([MON]), []).zone).toBe('open') // nothing counted: not judged
  })

  test('history fairness: a day before F3 has no Shower/Meditation and reads Movement as Workout done', () => {
    const day = { ...EMPTY_DAY, movement: true, sunlight: true, parents: true, friend: true, recharge: true }
    const e = pastEnergy(day, '2026-12-19', new Set(), DEFS)
    expect(e.items.map((i) => i.id)).toEqual(['sunlight', 'workout', 'recharge', 'parents', 'friend'])
    expect(e.share).toBe(1)
    expect(e.zone).toBe('good')
    expect(pastEnergy({ ...day, movement: false }, '2026-12-19', new Set(), DEFS).zone).toBe('good')
  })

  test('a day before F3 with a logged workout also counts Workout done', () => {
    const e = pastEnergy({ ...EMPTY_DAY, sunlight: true, parents: true, friend: true, recharge: true }, '2026-12-19', new Set(['2026-12-19']))
    expect(e.share).toBe(1)
  })
})

describe('user items (20.12): edit, remove, add', () => {
  const r = (over: Partial<ItemRow>): ItemRow => ({ id: 'x', title: 'X', label: 'X', icon: 'star', deadline: '12:00', added_on: THU, removed_on: null, ...over })
  /** The made-up base times with these rows on top (same id replaces). */
  const merged = (...rows: ItemRow[]) => mergeItems([...baseRows().filter((b) => !rows.some((x) => x.id === b.id)), ...rows])

  test('a changed built-in keeps its place in time order; a removed one stops counting on its removal day', () => {
    const defs = merged(...[r({ id: 'recharge', title: 'Nap', label: 'Nap', icon: 'bed', deadline: '14:00', removed_on: null }), r({ id: 'sunlight', title: 'Sunlight', label: 'Sun', icon: 'sun', deadline: '16:00', removed_on: THU })])
    expect(itemsOn(defs, '2026-12-23').map((d) => d.id)).toEqual(['shower', 'meditation', 'recharge', 'sunlight', 'workout', 'parents', 'friend'])
    expect(itemsOn(defs, THU).map((d) => d.id)).not.toContain('sunlight')
    expect(defs.find((d) => d.id === 'recharge')).toMatchObject({ title: 'Nap', icon: 'bed', deadline: '14:00' })
  })

  test('an added item counts from the day it was added, at its time; Workout can never be removed', () => {
    const defs = merged(...[r({ id: 'a1', title: 'Read', deadline: '21:30', added_on: THU }), r({ id: 'workout', title: 'Train', label: 'Train', removed_on: THU })])
    expect(itemsOn(defs, '2026-12-23').map((d) => d.id)).not.toContain('a1')
    expect(itemsOn(defs, THU).map((d) => d.id).at(-1)).toBe('a1')
    expect(itemsOn(defs, THU).find((d) => d.id === 'workout')).toMatchObject({ title: 'Train', until: null })
  })

  test('an added item is a hand check: its tick (by id) counts in the score', () => {
    const defs = merged(r({ id: 'a1', deadline: '21:30', added_on: THU }))
    const day = { ...all(true), a1: false }
    const e = energyDay(day, THU, at(THU, '20:00'), new Set([THU]), defs)
    expect(e.share).toBeCloseTo(7 / 8)
    expect(energyDay({ ...day, a1: true }, THU, at(THU, '20:00'), new Set([THU]), defs).share).toBe(1)
  })

  test('allItems lists removed items too, in time order', () => {
    const defs = merged(r({ id: 'a1', deadline: '06:00', removed_on: THU }))
    expect(allItems(defs)[0].id).toBe('a1')
  })
})
