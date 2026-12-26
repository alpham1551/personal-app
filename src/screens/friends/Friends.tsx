import './friends.css'
import { useRef, useState } from 'preact/hooks'
import { deleteFriend, FRIENDS_CHANGED, listFriends, newFriend, peekFriends, saveFriend, type Friend } from '../../data/friends'
import { useSaved } from '../../data/useSaved'
import { bucharestDate } from '../../health/measure'
import {
  ALL, BIRTHDAY_AHEAD, CLOSENESS, closenessTone, daysTogether, daysToBirthday, countMissing, filterFriends, initials, isPartner, nextSpecialDate, NONE,
  SPECIAL_AHEAD, valuesOf, type Closeness, type FriendFilter,
} from '../../friends/friends'
import { daysBetween } from '../../lists/todos'
import { Icon } from '../../ui/icons'
import { SwipeRow } from '../../ui/SwipeRow'
import { Tabs, type TabItem } from '../../ui/Tabs'
import { useUndo } from '../../ui/useUndo'
import { FriendProfile } from './FriendProfile'
import { FriendSheet } from './FriendSheet'
import { GroupList, GroupPage } from './Groups'
import { StatusFilter } from './StatusFilter'

/** Days to their nearest special date, or null when they have none. */
function nearestSpecial(fr: Friend, today: string): number | null {
  const ns = fr.special_dates.map((sd) => daysBetween(today, nextSpecialDate(sd, today)))
  return ns.length ? Math.min(...ns) : null
}

/** Kept while the app is open, so coming back from a profile keeps the search and filters. */
let last: FriendFilter = { q: '', city: ALL, closeness: ALL }

const VIEWS: TabItem[] = [{ id: 'people', label: 'People', icon: 'person' }, { id: 'groups', label: 'Social groups', icon: 'group' }]
const openView = (v: string) => { location.hash = v === 'groups' ? '#/friends/groups' : '#/friends' }

/** 20.12: Friends replaces Home & rent. `id` = a profile (#/friends/<id>), none = the list; 26.12: `groups` = social groups, ?id= one of them. */
export function Friends({ id, params = {} }: { id?: string; params?: Record<string, string> }) {
  const { data, error } = useSaved<Friend[]>(peekFriends, listFriends, 'friends', [FRIENDS_CHANGED])
  if (id === 'groups') {
    return params.id ? <GroupPage key={params.id} id={params.id} friends={data} /> : (
      <main class="screen friends">
        <h1 class="screen__title">Friends<span class="screen__cursor">_</span></h1>
        <Tabs items={VIEWS} current="groups" onChange={openView} />
        <section role="tabpanel" id="panel-groups" aria-labelledby="tab-groups" class="friends__panel"><GroupList friends={data} /></section>
      </main>
    )
  }
  return id ? <FriendProfile id={id} friends={data} error={error} /> : <FriendList friends={data} error={error} />
}

function FriendList({ friends, error }: { friends: Friend[] | null; error: string }) {
  const today = bucharestDate(new Date())
  const [f, setF] = useState<FriendFilter>(last)
  const [adding, setAdding] = useState('')
  const [editing, setEditing] = useState<Friend | null>(null)
  const [err, setErr] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  const [offerUndo, undoLine] = useUndo()
  const set = (k: keyof FriendFilter, v: string) => { const next = { ...f, [k]: v }; last = next; setF(next) }

  const all = friends ?? []
  const shown = filterFriends(all, f)
  const cities = valuesOf(all, 'city', 'name')
  // 22.12: the status numbers count the people who match the search and the location.
  const near = filterFriends(all, { ...f, closeness: ALL })
  const counts = Object.fromEntries(CLOSENESS.map((c) => [c, near.filter((x) => x.closeness === c).length])) as Record<Closeness, number>
  // A location nobody has any more (the only friend in a city moved) falls back to everyone.
  if (friends && f.city !== ALL && f.city !== NONE && !cities.some((c) => c.value === f.city)) {
    const fixed = { ...f, city: ALL }
    last = fixed
    setF(fixed)
  }
  // "Not set" was removed (20.12): a filter still holding it shows everyone.
  if (f.closeness === NONE) { const fixed = { ...f, closeness: ALL }; last = fixed; setF(fixed) }
  const filtered = f.q.trim() || f.city !== ALL || f.closeness !== ALL

  async function add(e: Event) {
    e.preventDefault()
    const name = (addRef.current?.value ?? adding).trim().replace(/\s+/g, ' ')
    if (!name) return
    if (name.length > 120) { setErr('Name: 1 to 120 characters'); return }
    setErr('')
    const fr = newFriend(name, new Date())
    try {
      await saveFriend(fr)
      setAdding('')
      location.hash = `#/friends/${fr.id}`
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)) }
  }

  async function trash(fr: Friend) {
    setErr('')
    // Their to-dos keep the link (no foreign key), so Undo brings everything back.
    offerUndo(`${fr.name} deleted`, () => {
      const back = { ...fr } as Friend & { queued?: true }
      delete back.queued
      saveFriend(back).catch((x) => setErr(x instanceof Error ? x.message : String(x)))
    })
    try { await deleteFriend(fr.id) } catch (x) { setErr(x instanceof Error ? x.message : String(x)) }
  }

  return (
    <main class="screen friends">
      <h1 class="screen__title">Friends<span class="screen__cursor">_</span></h1>
      <Tabs items={VIEWS} current="people" onChange={openView} />
      <section role="tabpanel" id="panel-people" aria-labelledby="tab-people" class="friends__panel">
      {(error || err) && <p class="alert" role="alert">{err || error}</p>}

      <label class="fr-search">
        <Icon name="search" size={20} color="#9BA3AF" />
        <input type="search" aria-label="Search friends" placeholder="Name, likes, work, notes…" value={f.q}
          autoComplete="off" onInput={(e) => set('q', (e.target as HTMLInputElement).value)} />
      </label>
      {/* 22.12: only two filters, location (A–Z) and status. */}
      <select class="dd fr-place" aria-label="Location" value={f.city} onChange={(e) => set('city', (e.target as HTMLSelectElement).value)}>
        <option value={ALL}>Location</option>
        {cities.map((c) => <option key={c.value} value={c.value}>{c.value} ({c.count})</option>)}
        <option value={NONE}>No location yet ({countMissing(all, 'city')})</option>
      </select>
      <StatusFilter counts={counts} value={f.closeness} onChange={(v) => set('closeness', v)} />

      {friends === null ? (!error && <p class="soon">Loading…</p>) : (
        <>
          {/* Read out only: the ring's middle shows the number. */}
          <p class="fr-count" role="status">{filtered ? `${shown.length} of ${all.length} people` : `${all.length} people`}</p>
          {shown.length === 0 && <p class="soon">{all.length ? 'Nobody matches' : 'No friends yet'}</p>}
          <ul class="fr-list">
            {shown.map((fr) => {
              const n = daysToBirthday(fr, today)
              const soon = n !== null && n <= BIRTHDAY_AHEAD
              // 20.12: a heart chip for a special date 7 days away or less; a partner shows the days together,
              // first in the line so a narrow phone never cuts it off (review 20.12).
              const sp = nearestSpecial(fr, today)
              const spSoon = sp !== null && sp <= SPECIAL_AHEAD
              const together = isPartner(fr.circle) ? daysTogether(fr, today) : null
              const tone = closenessTone(fr.closeness)
              return (
                <SwipeRow key={fr.id} as="li" label={fr.name} onEdit={() => setEditing(fr)} onTrash={() => void trash(fr)}>
                  <a class={`fr-row${tone ? ` fr-row--${tone}` : ''}`} href={`#/friends/${fr.id}`}>
                    <span class="fr-row__ini" aria-hidden="true">{initials(fr)}</span>
                    <span class="fr-row__text">
                      <span class="fr-row__name">{fr.name}</span>
                      <span class="fr-row__sub">{[together !== null && `${together} ${together === 1 ? 'day' : 'days'} together`, fr.city ?? 'No city', fr.circle, fr.closeness].filter(Boolean).join(' · ')}</span>
                    </span>
                    {(soon || spSoon) && (
                      <span class="fr-row__chips">
                        {soon && (
                          <span class="fr-row__bday" aria-label={`Birthday ${n === 0 ? 'today' : `in ${n} days`}`}>
                            <Icon name="cake" size={16} />{n === 0 ? 'today' : `${n}d`}
                          </span>
                        )}
                        {spSoon && (
                          <span class="fr-row__bday" aria-label={`Special date ${sp === 0 ? 'today' : `in ${sp} days`}`}>
                            <Icon name="heart" size={16} />{sp === 0 ? 'today' : `${sp}d`}
                          </span>
                        )}
                      </span>
                    )}
                  </a>
                </SwipeRow>
              )
            })}
          </ul>
        </>
      )}

      <form class="fr-bar" onSubmit={add}>
        <input ref={addRef} value={adding} aria-label="Add a friend" placeholder="Add a friend, press Enter" maxLength={120}
          enterKeyHint="enter" autoComplete="off" onInput={(e) => setAdding((e.target as HTMLInputElement).value)} />
      </form>
      </section>

      {undoLine}
      {editing && <FriendSheet friend={editing} friends={all} onClose={() => setEditing(null)} onDeleted={() => setEditing(null)} />}
    </main>
  )
}
