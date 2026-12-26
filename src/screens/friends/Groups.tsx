import './groups.css'
import { useRef, useState } from 'preact/hooks'
import type { Friend } from '../../data/friends'
import { deleteGroup, GROUPS_CHANGED, listGroups, newGroup, patchGroup, patchGroupWith, peekGroups, saveGroup, setMember } from '../../data/groups'
import { useSaved } from '../../data/useSaved'
import { displayName, fold, initials, newKey } from '../../friends/friends'
import { average, byDate, checkName, metOn, SCORES, scoreTone, sortGroups, type SocialGroup, type Visit } from '../../friends/groups'
import { bucharestDate } from '../../health/measure'
import { addDays, daysBetween } from '../../lists/todos'
import { DatePicker, toIso, toParts, yearRange, type Parts } from '../../ui/DatePicker'
import { Icon } from '../../ui/icons'
import { SwipeRow } from '../../ui/SwipeRow'
import { useUndo } from '../../ui/useUndo'
import { dayMonthYear, EditSheet } from './EditSheet'

const msg = (x: unknown) => (x instanceof Error ? x.message : String(x))
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const tone = (n: number | null) => { const t = scoreTone(n); return t ? ` gr--${t}` : '' }
export const useGroups = () => useSaved<SocialGroup[]>(peekGroups, listGroups, 'groups', [GROUPS_CHANGED])

/** Ticks show at once and a second tap undoes the first, also while the save is still on its way. */
function useTicks(saved: (id: string) => boolean, save: (id: string, on: boolean) => Promise<unknown>, onError: (m: string) => void) {
  const [want, setWant] = useState<Record<string, boolean>>({})
  const ref = useRef<Record<string, boolean>>({})
  const flying = useRef<Record<string, number>>({})
  const put = (next: Record<string, boolean>) => { ref.current = next; setWant(next) }
  return {
    isOn: (id: string) => want[id] ?? saved(id),
    toggle: (id: string) => {
      const on = !(ref.current[id] ?? saved(id))
      put({ ...ref.current, [id]: on })
      flying.current[id] = (flying.current[id] ?? 0) + 1
      save(id, on).catch((x) => onError(msg(x))).finally(() => {
        if (--flying.current[id] > 0) return
        const { [id]: _done, ...rest } = ref.current
        put(rest)
      })
    },
  }
}

/** 26.12: every social group, best felt first. */
export function GroupList({ friends }: { friends: Friend[] | null }) {
  const { data, error } = useGroups()
  const [adding, setAdding] = useState('')
  const [renaming, setRenaming] = useState<SocialGroup | null>(null)
  const [err, setErr] = useState('')
  const addRef = useRef<HTMLInputElement>(null)
  const saving = useRef(false)
  const [offerUndo, undoLine] = useUndo()
  const all = data ?? []

  async function add(e: Event) {
    e.preventDefault()
    const raw = addRef.current?.value ?? adding
    if (!raw.trim() || saving.current) return
    const { name, error: bad } = checkName(raw, all)
    setErr(bad)
    if (bad) return
    const g = newGroup(name, new Date())
    saving.current = true
    try { await saveGroup(g); setAdding(''); location.hash = `#/friends/groups?id=${g.id}` } catch (x) { setErr(msg(x)) } finally { saving.current = false }
  }
  function trash(g: SocialGroup) {
    setErr('')
    offerUndo(`${g.name} deleted`, () => { saveGroup(g).catch((x) => setErr(msg(x))) })
    deleteGroup(g.id).catch((x) => setErr(msg(x)))
  }

  return (
    <>
      {(error || err) && <p class="alert" role="alert">{err || error}</p>}
      {data === null ? (!error && <p class="soon">Loading…</p>) : all.length === 0 && <p class="soon">No social groups yet. Add the first one below.</p>}
      <ul class="fr-list">
        {sortGroups(all).map((g) => {
          const avg = average(g)
          const last = byDate(g.visits)[0]
          const people = friends ? g.member_ids.filter((id) => friends.some((f) => f.id === id)).length : g.member_ids.length
          return (
            <SwipeRow key={g.id} as="li" label={g.name} onEdit={() => setRenaming(g)} onTrash={() => trash(g)}>
              <a class={`fr-row gr-row${tone(avg)}`} href={`#/friends/groups?id=${g.id}`}>
                <span class="fr-row__ini" aria-label={avg === null ? 'No score yet' : `Average ${avg} of 10`}>{avg ?? '–'}</span>
                <span class="fr-row__text">
                  <span class="fr-row__name">{g.name}</span>
                  <span class="fr-row__sub">{[plural(people, 'person', 'people'), last ? `last ${dayMonthYear(last.date)}` : 'no visits yet'].join(' · ')}</span>
                </span>
              </a>
            </SwipeRow>
          )
        })}
      </ul>
      <form class="fr-bar" onSubmit={add}>
        <input ref={addRef} value={adding} aria-label="Add a social group" placeholder="Add a social group, press Enter" maxLength={80}
          enterKeyHint="enter" autoComplete="off" onInput={(e) => setAdding((e.target as HTMLInputElement).value)} />
      </form>
      {undoLine}
      {renaming && <RenameSheet g={renaming} groups={all} onClose={() => setRenaming(null)} />}
    </>
  )
}

/** One group: how it felt each time, and who is in it. */
export function GroupPage({ id, friends }: { id: string; friends: Friend[] | null }) {
  const { data, error } = useGroups()
  const today = bucharestDate(new Date())
  const [visit, setVisit] = useState<Visit | 'new' | null>(null)
  const [picking, setPicking] = useState(false)
  const [editing, setEditing] = useState(false)
  const [err, setErr] = useState('')
  const g = data?.find((x) => x.id === id)
  const back = <a class="fr-back" href="#/friends/groups"><Icon name="left" size={20} /> Social groups</a>
  if (!g) {
    return (
      <main class="screen friends">
        {back}
        {error && <p class="alert" role="alert">{error}</p>}
        <p class="soon">{data === null ? 'Loading…' : 'This group does not exist any more'}</p>
      </main>
    )
  }
  const avg = average(g)
  const met = metOn(g)
  const members = (friends ?? []).filter((f) => g.member_ids.includes(f.id))
  const setVisits = (fn: (vs: Visit[]) => Visit[]) => patchGroupWith(g.id, (cur) => ({ visits: fn(cur.visits) }))
  return (
    <main class="screen friends fr-profile">
      <div class="fr-top">
        {back}
        <button type="button" class="btn-secondary fr-edit" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <h1 class="screen__title fr-name">{g.name}</h1>
      {(error || err) && <p class="alert" role="alert">{err || error}</p>}
      <section class={`gr-card${tone(avg)}`} aria-label="How it feels">
        <span class="gr-card__num">{avg ?? '–'}<small>/10</small></span>
        <span class="gr-card__text">
          <b>{avg === null ? 'No score yet' : `Average of ${plural(g.visits.length, 'visit', 'visits')}`}</b>
          <span>{met ? `First met ${dayMonthYear(met)}` : 'Add the first time you met'}</span>
        </span>
      </section>
      <button type="button" class="btn-primary" onClick={() => setVisit('new')}>Add a visit</button>

      {g.visits.length > 0 && (
        <section class="fr-sec" aria-label="Visits">
          <h2 class="fr-sec__title">Visits</h2>
          {byDate(g.visits).map((v) => (
            <button key={v.key} type="button" class="fr-drow fr-tap" onClick={() => setVisit(v)}>
              <span class={`gr-score${tone(v.score)}`} aria-label={`${v.score} of 10`}>{v.score}</span>
              <span class="fr-drow__text fr-drow__text--wrap"><b>{dayMonthYear(v.date)}</b>{v.note && `\n${v.note}`}</span>
            </button>
          ))}
        </section>
      )}

      <section class="fr-sec" aria-label="People">
        <h2 class="fr-sec__title">People{members.length > 0 && ` (${members.length})`}</h2>
        {members.map((f) => (
          <a key={f.id} class="fr-drow gr-person" href={`#/friends/${f.id}`}>
            <span class="gr-ini" aria-hidden="true">{initials(f)}</span><span class="fr-drow__text">{displayName(f)}</span>
          </a>
        ))}
        <button type="button" class="fr-add" onClick={() => setPicking(true)}>{members.length ? 'Add or remove people' : '+ Add people'}</button>
      </section>

      {visit && <VisitSheet v={visit === 'new' ? null : visit} today={today} onClose={() => setVisit(null)}
        onSave={(v) => setVisits((vs) => (vs.some((x) => x.key === v.key) ? vs.map((x) => (x.key === v.key ? v : x)) : [...vs, v]))}
        onRemove={(key) => setVisits((vs) => vs.filter((x) => x.key !== key))} />}
      {picking && <PeopleSheet g={g} friends={friends ?? []} onError={setErr} onClose={() => setPicking(false)} />}
      {editing && <RenameSheet g={g} groups={data ?? []} onClose={() => setEditing(false)} onDeleted={() => { location.hash = '#/friends/groups' }} />}
    </main>
  )
}

function VisitSheet({ v, today, onSave, onRemove, onClose }: {
  v: Visit | null; today: string; onSave: (v: Visit) => Promise<unknown>; onRemove: (key: string) => Promise<unknown>; onClose: () => void
}) {
  const yesterday = addDays(today, -1)
  const [when, setWhen] = useState<Parts>(toParts(v?.date ?? today))
  const [other, setOther] = useState(!!v && v.date !== today && v.date !== yesterday)
  const [score, setScore] = useState<number | null>(v?.score ?? null)
  const [note, setNote] = useState(v?.note ?? '')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  // The sheet stays open until the save lands, so a refused save keeps what was typed.
  const finish = (saved: Promise<unknown>) => { setBusy(true); setError(''); saved.then(onClose, (x) => { setError(msg(x)); setBusy(false) }) }
  const date = toIso(when)
  const quick = (iso: string) => { setOther(false); setWhen(toParts(iso)) }

  function onSubmit(e: Event) {
    e.preventDefault()
    if (busy) return
    if (!date) { setError('Pick day, month and year'); return }
    if (daysBetween(today, date) > 0) { setError('This day has not come yet'); return }
    if (score === null) { setError('Tap how it felt, 1 to 10'); return }
    finish(onSave({ key: v?.key ?? newKey(8), date, score, note: note.trim() || null }))
  }
  const chip = (label: string, on: boolean, act: () => void) => (
    <button type="button" class="gr-pick" data-autofocus={on} aria-pressed={on ? 'true' : 'false'} onClick={act}>{label}</button>
  )
  return (
    <EditSheet id="gr-visit-title" title={v ? 'Edit visit' : 'Add a visit'} onClose={onClose}>
      <form class="meal-form" onSubmit={onSubmit}>
        <div class="meal-form__field">When
          <div class="gr-picks" role="group" aria-label="When">
            {chip('Today', !other && date === today, () => quick(today))}
            {chip('Yesterday', !other && date === yesterday, () => quick(yesterday))}
            {chip('Other day', other, () => setOther(true))}
          </div>
          {other && <DatePicker label="When" value={when} onChange={setWhen} years={yearRange(1980, Number(today.slice(0, 4)))} />}
        </div>
        <div class="meal-form__field">How I felt there
          <div class="gr-scores" role="group" aria-label="How I felt, 1 to 10">
            {SCORES.map((n) => (
              <button key={n} type="button" class={`gr-num${score === n ? tone(n) : ''}`} aria-pressed={score === n ? 'true' : 'false'} onClick={() => { setScore(n); setError('') }}>{n}</button>
            ))}
          </div>
        </div>
        <label class="meal-form__field">Why (optional)<textarea class="fr-area" value={note} maxLength={500} rows={2}
          onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} /></label>
        {error && <p class="alert" role="alert">{error}</p>}
        <div class="meal-form__actions">
          <button type="submit" class="btn-primary" disabled={busy}>Save</button>
          {v && (confirm
            ? <span class="fr-confirm">Remove? <button type="button" class="btn-secondary" disabled={busy} onClick={() => finish(onRemove(v.key))}>Yes</button></span>
            : <button type="button" class="btn-secondary" onClick={() => setConfirm(true)}>Remove</button>)}
        </div>
      </form>
    </EditSheet>
  )
}

/** Tap a person to put them in the group or take them out; saved at once. */
function PeopleSheet({ g, friends, onError, onClose }: { g: SocialGroup; friends: Friend[]; onError: (m: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const ticks = useTicks((id) => g.member_ids.includes(id), (id, on) => setMember(g.id, id, on), (m) => { onError(m); onClose() })
  const shown = friends.filter((f) => fold(`${f.name} ${f.nickname ?? ''} ${f.circle ?? ''} ${f.city ?? ''}`).includes(fold(q.trim())))
  return (
    <EditSheet id="gr-people-title" title={`People in ${g.name}`} onClose={onClose}>
      <label class="fr-search">
        <Icon name="search" size={20} color="#9BA3AF" />
        <input type="search" aria-label="Search people" placeholder="Name, circle or city" value={q} autoComplete="off" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </label>
      <div class="gr-people">
        {shown.map((f) => {
          const on = ticks.isOn(f.id)
          return (
            <button key={f.id} type="button" class="gr-check" aria-pressed={on ? 'true' : 'false'}
              onClick={() => ticks.toggle(f.id)}>
              <span class="gr-check__box">{on && <Icon name="check" size={18} />}</span>
              <span class="fr-drow__text">{displayName(f)}{f.circle && <small>{f.circle}</small>}</span>
            </button>
          )
        })}
        {shown.length === 0 && <p class="fr-quiet">Nobody matches</p>}
      </div>
      <button type="button" class="btn-primary" onClick={onClose}>Done</button>
    </EditSheet>
  )
}

function RenameSheet({ g, groups, onClose, onDeleted }: { g: SocialGroup; groups: SocialGroup[]; onClose: () => void; onDeleted?: () => void }) {
  const [name, setName] = useState(g.name)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  async function onSubmit(e: Event) {
    e.preventDefault()
    const c = checkName(name, groups, g.id)
    setError(c.error)
    if (c.error) return
    try { if (c.name !== g.name) await patchGroup(g.id, { name: c.name }); onClose() } catch (x) { setError(msg(x)) }
  }
  async function onDelete() {
    try { await deleteGroup(g.id); onClose(); onDeleted?.() } catch (x) { setError(msg(x)) }
  }
  return (
    <EditSheet id="gr-name-title" title="Edit group" onClose={onClose}>
      <form class="meal-form" onSubmit={onSubmit}>
        <label class="meal-form__field">Name<input value={name} maxLength={80} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
        {error && <p class="alert" role="alert">{error}</p>}
        <div class="meal-form__actions">
          <button type="submit" class="btn-primary">Save</button>
          {onDeleted && (confirm
            ? <button type="button" class="btn-secondary" onClick={onDelete}>Delete group and visits?</button>
            : <button type="button" class="btn-secondary" onClick={() => setConfirm(true)}>Delete</button>)}
        </div>
      </form>
    </EditSheet>
  )
}

/** On a friend's profile: the groups they are in; a tap on "+" adds or removes. */
export function FriendGroups({ friend }: { friend: Friend }) {
  const { data } = useGroups()
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const all = data ?? []
  const ticks = useTicks((id) => all.some((g) => g.id === id && g.member_ids.includes(friend.id)), (id, on) => setMember(id, friend.id, on), (m) => { setErr(m); setOpen(false) })
  const mine = all.filter((g) => ticks.isOn(g.id))
  return (
    <section class="fr-sec" aria-label="Social groups">
      <h2 class="fr-sec__title">Social groups</h2>
      {err && <p class="alert" role="alert">{err}</p>}
      {mine.length > 0 && <div class="fr-chips">{mine.map((g) => <a key={g.id} class="fr-chip gr-link" href={`#/friends/groups?id=${g.id}`}>{g.name}</a>)}</div>}
      {all.length > 0
        ? <button type="button" class="fr-add" onClick={() => setOpen(true)}>{mine.length ? 'Add or remove groups' : '+ Add to a group'}</button>
        : <a class="fr-add gr-first" href="#/friends/groups">+ Make a social group first</a>}
      {open && (
        <EditSheet id="gr-of-title" title={`Groups of ${displayName(friend)}`} onClose={() => setOpen(false)}>
          <div class="gr-people">
            {all.map((g) => {
              const on = ticks.isOn(g.id)
              return (
                <button key={g.id} type="button" class="gr-check" aria-pressed={on ? 'true' : 'false'}
                  onClick={() => { setErr(''); ticks.toggle(g.id) }}>
                  <span class="gr-check__box">{on && <Icon name="check" size={18} />}</span><span class="fr-drow__text">{g.name}</span>
                </button>
              )
            })}
          </div>
          <button type="button" class="btn-primary" onClick={() => setOpen(false)}>Done</button>
        </EditSheet>
      )}
    </section>
  )
}
