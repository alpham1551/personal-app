import { useState } from 'preact/hooks'
import { GOAL_LABELS, listPrivate, nextPosition, peekPrivate, PRIVATE_CHANGED, type GoalLabel, type PrivateLine } from '../../data/myPrivate'
import { useSaved } from '../../data/useSaved'
import { HiddenSwitch, LineSheet, useHideOnLeave } from './PrivateInfo'

const TOP = 3

/** Splits a goal text: lines before the first numbered one are the note, the first three goals are the top ones. */
export function splitGoals(text: string): { note: string; top: string[]; rest: string[] } {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const numbered = lines.findIndex((l) => /^\d+[.)]\s/.test(l))
  const start = Math.max(numbered, 0)
  const goals = lines.slice(start)
  return { note: lines.slice(0, start).join(' '), top: goals.slice(0, TOP), rest: goals.slice(TOP) }
}

/** "Time: own hours" gives the name "Time:" (shown bold) and the detail. A goal without a colon is all name. */
export function splitName(goal: string): { name: string; detail: string } {
  const end = goal.indexOf(':') + 1
  return end > 0 ? { name: goal.slice(0, end), detail: goal.slice(end) } : { name: goal, detail: '' }
}

/** The 1-year goals, then the 5-year goals, behind one switch, hidden like Private info. The text is typed in the app, never in the code. */
export function Goals({ say }: { say: (msg: string) => void }) {
  const [on, setOn] = useState(false)
  const [editing, setEditing] = useState<PrivateLine | null>(null)
  const { data } = useSaved<PrivateLine[]>(peekPrivate, listPrivate, on ? 'goals-on' : 'goals-off', [PRIVATE_CHANGED])
  useHideOnLeave(() => { setOn(false); setEditing(null) })

  const find = (label: GoalLabel) => data?.find((l) => l.label === label)
  const edit = (label: GoalLabel) => setEditing(find(label) ?? { id: crypto.randomUUID(), label, value: '', position: nextPosition(data ?? []), created_at: new Date().toISOString() })

  return (
    <section class="priv priv--goals" aria-label="Goals">
      <HiddenSwitch title="Goals" hint="Hidden · 1 year, 5 years" on={on} onToggle={() => { setOn(!on); setEditing(null) }} />
      {on && data === null && <p class="card-note">Loading…</p>}
      {on && data !== null && (
        <div class="priv-lines">
          {GOAL_LABELS.map((label) => <GoalRow key={label} label={label} text={find(label)?.value ?? ''} onEdit={() => edit(label)} />)}
        </div>
      )}
      {editing && <LineSheet line={editing} fixedLabel onClose={() => setEditing(null)} onSaved={(how) => { setEditing(null); say(how === 'queued' ? 'Saved on this phone · will sync' : 'Saved') }} />}
    </section>
  )
}

function GoalRow({ label, text, onEdit }: { label: GoalLabel; text: string; onEdit: () => void }) {
  const { note, top, rest } = splitGoals(text)
  return (
    <div class="priv-line">
      <button type="button" class="priv-line__main" aria-label={`Edit ${label}`} onClick={onEdit}>
        <span class="priv-line__label">{label}{note && ` · ${note}`}</span>
        {top.length === 0 && <span class="priv-line__value is-empty">Empty · tap to add</span>}
        {top.map((g) => {
          const { name, detail } = splitName(g.replace(/^\d+[.)]\s+/, ''))
          return <span key={g} class="goal-top"><span aria-hidden="true">⭐</span><span><strong>{name}</strong>{detail}</span></span>
        })}
        {rest.length > 0 && <span class="goal-rest">{rest.join('\n')}</span>}
      </button>
    </div>
  )
}
