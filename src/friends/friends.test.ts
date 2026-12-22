import { friend } from '../test/friendFixture'
import {
  ALL, birthdaysDue, birthdayText, birthdayTodoId, daysTogether, daysToBirthday, displayName, filterFriends, firstName, initials,
  isBirthdayTodo, isSpecialDateTodo, newKey, nextSpecialDate, NONE, nextBirthday, PARTNER, SPECIAL_AHEAD, specialDatesDue,
  specialTodoId, splitList, valuesOf, type SpecialDate, daysInMonth, isIsoDate, isPartner,
} from './friends'

const TODAY = '2026-12-20'

test('names: nickname in brackets is shown apart', () => {
  const f = friend({ name: 'Test Popa (Pipi)', nickname: 'Pipi' })
  expect(displayName(f)).toBe('Test Popa')
  expect(firstName(f)).toBe('Pipi')
  expect(firstName(friend({ name: 'Test Ana Pop' }))).toBe('Test')
  expect(initials(friend({ name: 'Ana Pop (Pi)' }))).toBe('AP')
})

test('next birthday rolls into next year; 29 Feb falls on 28 Feb in other years', () => {
  expect(nextBirthday(friend({ birth_day: 27, birth_month: 12 }), TODAY)).toBe('2026-12-27')
  expect(nextBirthday(friend({ birth_day: 12, birth_month: 1 }), TODAY)).toBe('2027-01-12')
  expect(nextBirthday(friend({ birth_day: 20, birth_month: 12 }), TODAY)).toBe('2026-12-20')
  expect(nextBirthday(friend({ birth_day: 29, birth_month: 2 }), TODAY)).toBe('2027-02-28')
  expect(nextBirthday(friend(), TODAY)).toBeNull()
  expect(daysToBirthday(friend({ birth_day: 27, birth_month: 12 }), TODAY)).toBe(7)
})

test('birthday text is day, month, year', () => {
  expect(birthdayText(friend({ birth_day: 27, birth_month: 4, birth_year: 1998 }))).toBe('27 Apr 1998')
  expect(birthdayText(friend({ birth_day: 5, birth_month: 7 }))).toBe('5 Jul')
})

test('due: 0..7 days ahead, once per year', () => {
  const in7 = friend({ birth_day: 1, birth_month: 1 })
  const in8 = friend({ birth_day: 2, birth_month: 1 })
  const done = friend({ birth_day: 27, birth_month: 12, bday_task_year: 2026 })
  const newYear = friend({ birth_day: 31, birth_month: 12, bday_task_year: 2026 }) // marked for 2026 already
  const next = friend({ birth_day: 30, birth_month: 12, bday_task_year: 2025 })
  expect(birthdaysDue([in7, in8, done, newYear, next, friend()], '2026-12-25').map((d) => [d.friend.id, d.date])).toEqual([
    [in7.id, '2027-01-01'], [next.id, '2026-12-30'],
  ])
})

test('birthday to-do id: valid uuid, same for the same friend and year, recognised', () => {
  const f = friend()
  const id = birthdayTodoId(f.id, 2026)
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  expect(birthdayTodoId(f.id, 2026)).toBe(id)
  expect(birthdayTodoId(f.id, 2027)).not.toBe(id)
  expect(isBirthdayTodo({ id, friend_id: f.id })).toBe(true)
  expect(isBirthdayTodo({ id: crypto.randomUUID(), friend_id: f.id })).toBe(false)
  expect(isBirthdayTodo({ id, friend_id: null })).toBe(false)
})

test('search ignores diacritics and looks in likes and work; filters combine; "-" = not set', () => {
  const a = friend({ name: 'Test Tănase', city: 'Brașov', circle: 'Hometown', likes: ['Tiramisu'], closeness: 'Friend' })
  const b = friend({ name: 'Test Berg', city: 'Berlin', circle: 'Volunteers', work: ['Business'] })
  const c = friend({ name: 'Test Abel', circle: 'Hometown' })
  const all = [a, b, c]
  const f = { q: '', city: ALL, closeness: ALL }
  expect(filterFriends(all, { ...f, q: 'tanase' })).toEqual([a])
  expect(filterFriends(all, { ...f, q: 'brasov' })).toEqual([a])
  expect(filterFriends(all, { ...f, q: 'tiramisu' })).toEqual([a])
  expect(filterFriends(all, { ...f, q: 'business' })).toEqual([b])
  expect(filterFriends(all, { ...f, city: 'Brașov' })).toEqual([a])
  expect(filterFriends(all, { ...f, city: NONE })).toEqual(all.filter((x) => !x.city).sort((x, y) => x.name.localeCompare(y.name, 'ro')))
  expect(filterFriends(all, { ...f, closeness: 'Acquaintance' })).toEqual([c, b])
  expect(filterFriends(all, { ...f, closeness: 'Friend' })).toEqual([a])
  expect(valuesOf(all, 'circle')).toEqual([{ value: 'Hometown', count: 2 }, { value: 'Volunteers', count: 1 }])
})

test('split list on commas and lines', () => {
  expect(splitList('Business, Programmer\nLegal ,')).toEqual(['Business', 'Programmer', 'Legal'])
})

// 20.12: partner, special dates, details, times together.
const sd = (p: Partial<SpecialDate>): SpecialDate => ({ key: 'a1b2', label: 'Test anniversary', day: 1, month: 1, year: null, task_year: null, ...p })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

test('days together: 01.09.2026 → 20.12.2026 = 110; null when unset or still ahead', () => {
  expect(PARTNER).toBe('Partner')
  expect(daysTogether(friend({ together_since: '2026-09-01' }), TODAY)).toBe(110)
  expect(daysTogether(friend({ together_since: TODAY }), TODAY)).toBe(0)
  expect(daysTogether(friend({ together_since: '2026-12-21' }), TODAY)).toBeNull()
  expect(daysTogether(friend(), TODAY)).toBeNull()
})

test('isPartner ignores case and spaces; isIsoDate / daysInMonth know real days (review 20.12)', () => {
  expect(['Partner', 'partner', ' PARTNER '].map(isPartner)).toEqual([true, true, true])
  expect([null, '', 'Partners', 'Spouse'].map(isPartner)).toEqual([false, false, false, false])
  expect(daysInMonth(2, null)).toBe(29)
  expect(daysInMonth(2, 2026)).toBe(28)
  expect(daysInMonth(4, 2026)).toBe(30)
  expect(['2026-12-20', '2024-02-29'].map(isIsoDate)).toEqual([true, true])
  expect(['2026-13-45', '2026-02-29', '2026-04-31', '2026-00-10', '12.10.2026', 20261220, null].map(isIsoDate)).toEqual([false, false, false, false, false, false, false])
})

test('next special date: this year, today, rolls into next year, 29 Feb → 28 Feb, never before its own year', () => {
  expect(nextSpecialDate(sd({ day: 27, month: 12 }), TODAY)).toBe('2026-12-27')
  expect(nextSpecialDate(sd({ day: 20, month: 12 }), TODAY)).toBe('2026-12-20')
  expect(nextSpecialDate(sd({ day: 19, month: 12 }), TODAY)).toBe('2027-12-19')
  expect(nextSpecialDate(sd({ day: 12, month: 1, year: 2024 }), TODAY)).toBe('2027-01-12')
  expect(nextSpecialDate(sd({ day: 29, month: 2 }), TODAY)).toBe('2027-02-28')
  expect(nextSpecialDate(sd({ day: 29, month: 2 }), '2028-01-10')).toBe('2028-02-29')
  expect(nextSpecialDate(sd({ day: 25, month: 12, year: 2027 }), TODAY)).toBe('2027-12-25')
})

test('special dates due: 0..7 days ahead, once per year (task_year), several per friend', () => {
  expect(SPECIAL_AHEAD).toBe(7)
  const a = friend({ special_dates: [
    sd({ key: '0001', day: 1, month: 1 }), // 7 days from 25.12: in
    sd({ key: '0002', day: 2, month: 1 }), // 8 days: out
    sd({ key: '0003', day: 27, month: 12, task_year: 2026 }), // made already this year
  ] })
  const b = friend({ special_dates: [
    sd({ key: '0004', day: 31, month: 12, task_year: 2025 }), // last year's mark: in
    sd({ key: '0005', day: 1, month: 1, task_year: 2026 }), // falls in 2027, marked 2026: in
  ] })
  expect(specialDatesDue([a, b, friend()], '2026-12-25').map((d) => [d.friend.id, d.date.key, d.on])).toEqual([
    [a.id, '0001', '2027-01-01'], [b.id, '0004', '2026-12-31'], [b.id, '0005', '2027-01-01'],
  ])
  expect(specialDatesDue([friend({ special_dates: [sd({ day: 1, month: 1, task_year: 2027 })] })], '2026-12-25')).toEqual([])
})

test('special-date to-do id: valid uuid, stable, per key and day, never taken for a birthday one (and back)', () => {
  const f = friend()
  const id = specialTodoId(f.id, 'a1b2', '2026-12-25')
  expect(id).toMatch(UUID)
  expect(id).toHaveLength(36)
  expect(specialTodoId(f.id, 'a1b2', '2026-12-25')).toBe(id)
  expect(specialTodoId(f.id, 'a1b2', '2027-12-25')).not.toBe(id)
  expect(specialTodoId(f.id, 'ffff', '2026-12-25')).not.toBe(id)
  // A date moved to another day that year gets its own row (review 20.12); the key stays at 27..31.
  expect(specialTodoId(f.id, 'a1b2', '2026-12-27')).not.toBe(id)
  expect(specialTodoId(f.id, 'a1b2', '2026-11-25')).not.toBe(id)
  expect(id.slice(27, 31)).toBe('a1b2')
  // Every day of the years ahead packs into a different 5-hex tail.
  const tails = new Set<string>()
  for (let y = 2026; y <= 2030; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) tails.add(specialTodoId(f.id, 'a1b2', `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`).slice(31))
  expect(tails.size).toBe(5 * 12 * 31)
  expect(specialTodoId(f.id, 'a1b2', '4047-12-31')).toMatch(UUID)
  expect(isSpecialDateTodo({ id, friend_id: f.id })).toBe(true)
  expect(isSpecialDateTodo({ id, friend_id: null })).toBe(false)
  expect(isSpecialDateTodo({ id, friend_id: friend().id.replace(/^f/, 'e') })).toBe(false)
  expect(isSpecialDateTodo({ id: crypto.randomUUID(), friend_id: f.id })).toBe(false)
  const bday = birthdayTodoId(f.id, 2026)
  expect(isBirthdayTodo({ id, friend_id: f.id })).toBe(false)
  expect(isSpecialDateTodo({ id: bday, friend_id: f.id })).toBe(false)
})

test('new keys: n lowercase hex characters, different each time', () => {
  expect(newKey(4)).toMatch(/^[0-9a-f]{4}$/)
  expect(newKey(6)).toMatch(/^[0-9a-f]{6}$/)
  expect(newKey(5)).toMatch(/^[0-9a-f]{5}$/)
  expect(new Set(Array.from({ length: 50 }, () => newKey(6))).size).toBeGreaterThan(45)
})

test('search also looks in details, special date labels and times together; sort kept', () => {
  const a = friend({ name: 'Test Zara', details: [{ section: 'Copilărie', label: 'Favourite toy', value: 'A red\nbicycle' }] })
  const b = friend({ name: 'Test Bianca', special_dates: [sd({ label: 'Ziua numelui' })] })
  const c = friend({ name: 'Test Ana', moments: [{ key: 'abc123', date: '2026-10-12', what: 'Concert night', place: 'Brașov' }] })
  const all = [a, b, c]
  const f = { q: '', city: ALL, closeness: ALL }
  expect(filterFriends(all, { ...f, q: 'copilarie' })).toEqual([a])
  expect(filterFriends(all, { ...f, q: 'bicycle' })).toEqual([a])
  expect(filterFriends(all, { ...f, q: 'favourite toy' })).toEqual([a])
  expect(filterFriends(all, { ...f, q: 'numelui' })).toEqual([b])
  expect(filterFriends(all, { ...f, q: 'concert' })).toEqual([c])
  expect(filterFriends(all, { ...f, q: 'brasov' })).toEqual([c])
  expect(filterFriends(all, f)).toEqual([c, b, a])
})

// City rule, A–Z circles, counts for every filter (made-up names).
import { cityFromKnown as cityRule, countMissing as missing, DEFAULT_CLOSENESS as DEF, valuesOf as values } from './friends'
import { newFriend as makeFriend } from '../data/friends'

// Made-up rules: whole word, case ignored, first match wins.
const RULES = [{ match: 'Test Club', city: 'Testville' }, { match: 'Bob', city: 'Sampleton' }, { match: 'Ștefan', city: 'Sampleton' }, { match: 'club', city: 'Elsewhere' }]

test('cityFromKnown: the first whole-word rule wins; volunteers get none when a volunteer circle is set; no rules = nothing', () => {
  expect(cityRule('Test Club', 'From the club', RULES)).toBe('Testville')
  expect(cityRule('Through friends', 'Wife of bob Sample', RULES)).toBe('Sampleton')
  expect(cityRule(null, 'Neighbour of ȘTEFAN', RULES)).toBe('Sampleton')
  expect(cityRule('School', 'Met at the chess club', RULES)).toBe('Elsewhere')
  expect(cityRule('Hometown', 'Friend from Hometown', RULES)).toBeNull()
  expect(cityRule(null, 'Bobby from work', RULES)).toBeNull() // "Bob" only as a whole word
  expect(cityRule(null, 'Ștefania from work', RULES)).toBeNull()
  expect(cityRule(null, null, RULES)).toBeNull()
  expect(cityRule('Volunteers', 'Volunteer / From Test Club', RULES, 'Test Club')).toBeNull()
  expect(cityRule('Volunteers', 'Volunteer / From Test Club', RULES)).toBe('Testville')
  expect(cityRule('Test Club', 'From Test Club')).toBeNull()
  expect(cityRule('Test Club', 'From Test Club', [])).toBeNull()
})

test('circles A–Z, cities most used first; missing counts', () => {
  const all = [
    friend({ name: 'Test A', circle: 'Work', city: 'Cluj' }), friend({ name: 'Test B', circle: 'Test Club', city: 'Cluj' }),
    friend({ name: 'Test C', circle: 'Test Club', city: 'Arad' }), friend({ name: 'Test D', circle: 'Alpha Org', city: null }),
  ]
  expect(values(all, 'circle', 'name')).toEqual([{ value: 'Alpha Org', count: 1 }, { value: 'Test Club', count: 2 }, { value: 'Work', count: 1 }])
  expect(values(all, 'city').map((c) => c.value)).toEqual(['Cluj', 'Arad'])
  expect(missing(all, 'city')).toBe(1)
  expect(missing(all, 'circle')).toBe(0)
})

test('a new friend starts as an acquaintance', () => {
  expect(DEF).toBe('Acquaintance')
  expect(makeFriend('Test New', new Date('2026-12-20T10:00:00Z')).closeness).toBe('Acquaintance')
})

test('closeness: 3 steps bottom to top; anything else is Acquaintance (20.12)', async () => {
  const { CLOSENESS, toCloseness } = await import('./friends')
  const { toFriend } = await import('../data/friends')
  expect([...CLOSENESS]).toEqual(['Acquaintance', 'Friend', 'Close friend'])
  expect(['Acquaintance', 'Friend', 'Close friend'].map(toCloseness)).toEqual(['Acquaintance', 'Friend', 'Close friend'])
  expect([null, undefined, '', 'Contact', 'friend', 3].map(toCloseness)).toEqual(Array(6).fill('Acquaintance'))
  // An old copy on the phone with "Contact" or nothing reads as Acquaintance.
  expect(toFriend({ ...friend({ name: 'Test Old' }), closeness: 'Contact' }).closeness).toBe('Acquaintance')
  expect(toFriend({ ...friend({ name: 'Test Old' }), closeness: null }).closeness).toBe('Acquaintance')
})

import { circleFor, closenessTone, mentionsVolunteer } from './friends'

test('with a volunteer circle set, volunteers go into it (circle or "know from", any case, Romanian too); a partner stays Partner', () => {
  const V = 'Test Circle'
  expect(circleFor('Volunteers', 'Volunteer at the fair', V)).toBe(V)
  expect(circleFor('Hometown', 'VOLUNTEER at the summer camp', V)).toBe(V)
  expect(circleFor(null, 'Voluntar la Test Project', V)).toBe(V)
  expect(circleFor(' partner ', 'Volunteer at the fair', V)).toBe('Partner')
  expect(circleFor('Hometown', 'Friend from Hometown', V)).toBe('Hometown')
  expect(circleFor(null, null, V)).toBeNull()
  expect(mentionsVolunteer('School', 'Colleague')).toBe(false)
  expect(circleFor('School', 'Involuntary roommate abroad', V)).toBe('School') // whole-word start only
  expect(mentionsVolunteer(null, 'Met involuntar la Hometown')).toBe(false)
})

test('no volunteer circle set: the circle stays as typed (a partner is still Partner)', () => {
  expect(circleFor('Volunteers', 'Volunteer at the fair')).toBe('Volunteers')
  expect(circleFor(null, 'Voluntar la Test Project', null)).toBeNull()
  expect(circleFor('partner', null)).toBe('Partner')
})

test('closeness colour: Friend yellow, Close friend blue, Acquaintance none (20.12)', () => {
  expect(closenessTone('Friend')).toBe('friend')
  expect(closenessTone('Close friend')).toBe('close')
  expect(closenessTone('Acquaintance')).toBeNull()
})
