import { useState } from 'preact/hooks'
import { GOAL_LABELS, listPrivate, nextPosition, peekPrivate, PRIVATE_CHANGED, type GoalLabel, type PrivateLine } from '../../data/myPrivate'
import { useSaved } from '../../data/useSaved'
import { HiddenSwitch, LineSheet, useHideOnLeave } from './PrivateInfo'

/** The 5-year and 1-year goals, each behind its own switch, hidden like Private info. */
export function Goals({ say }: { say: (msg: string) => void }) {
  return <>{GOAL_LABELS.map((label) => <GoalSection key={label} label={label} say={say} />)}</>
}

/** One text per section. Tap it to edit; the text is typed in the app and never lives in the code. */
function GoalSection({ label, say }: { label: GoalLabel; say: (msg: string) => void }) {
  const [on, setOn] = useState(false)
  const [editing, setEditing] = useState<PrivateLine | null>(null)
  const { data } = useSaved<PrivateLine[]>(peekPrivate, listPrivate, on ? 'goals-on' : 'goals-off', [PRIVATE_CHANGED])
  useHideOnLeave(() => { setOn(false); setEditing(null) })

  const line = data?.find((l) => l.label === label)
  const edit = () => setEditing(line ?? { id: crypto.randomUUID(), label, value: '', position: nextPosition(data ?? []), created_at: new Date().toISOString() })

  return (
    <section class="priv priv--goals" aria-label={label}>
      <HiddenSwitch title={label} hint="Hidden" on={on} onToggle={() => { setOn(!on); setEditing(null) }} />
      {on && data === null && <p class="card-note">Loading…</p>}
      {on && data !== null && (
        <div class="priv-line">
          <button type="button" class="priv-line__main" aria-label={`Edit ${label}`} onClick={edit}>
            <span class={`priv-line__value${line?.value ? '' : ' is-empty'}`}>{line?.value || 'Empty · tap to add'}</span>
          </button>
        </div>
      )}
      {editing && <LineSheet line={editing} fixedLabel onClose={() => setEditing(null)} onSaved={(how) => { setEditing(null); say(how === 'queued' ? 'Saved on this phone · will sync' : 'Saved') }} />}
    </section>
  )
}
