import { useState } from 'preact/hooks'
import { listPrivate, nextPosition, peekPrivate, PRIVATE_CHANGED, VALUE_LABELS, type PrivateLine, type ValueLabel } from '../../data/myPrivate'
import { useSaved } from '../../data/useSaved'
import { HiddenSwitch, LineSheet, useHideOnLeave } from './PrivateInfo'

/** Personal, financial and relational values behind one switch, hidden like Goals. The text is typed in the app, never in the code. */
export function Values({ say }: { say: (msg: string) => void }) {
  const [on, setOn] = useState(false)
  const [editing, setEditing] = useState<PrivateLine | null>(null)
  const { data } = useSaved<PrivateLine[]>(peekPrivate, listPrivate, on ? 'values-on' : 'values-off', [PRIVATE_CHANGED])
  useHideOnLeave(() => { setOn(false); setEditing(null) })

  const find = (label: ValueLabel) => data?.find((l) => l.label === label)
  const edit = (label: ValueLabel) => setEditing(find(label) ?? { id: crypto.randomUUID(), label, value: '', position: nextPosition(data ?? []), created_at: new Date().toISOString() })

  return (
    <section class="priv" aria-label="Values">
      <HiddenSwitch title="Values" hint="Hidden · personal, financial, relational" on={on} onToggle={() => { setOn(!on); setEditing(null) }} />
      {on && data === null && <p class="card-note">Loading…</p>}
      {on && data !== null && (
        <div class="priv-lines">
          {VALUE_LABELS.map((label) => {
            const text = find(label)?.value
            return (
              <div key={label} class="priv-line">
                <button type="button" class="priv-line__main" aria-label={`Edit ${label}`} onClick={() => edit(label)}>
                  <span class="priv-line__label">{label}</span>
                  <span class={`priv-line__value${text ? '' : ' is-empty'}`}>{text || 'Empty · tap to add'}</span>
                </button>
              </div>
            )
          })}
        </div>
      )}
      {editing && <LineSheet line={editing} fixedLabel="Values" onClose={() => setEditing(null)} onSaved={(how) => { setEditing(null); say(how === 'queued' ? 'Saved on this phone · will sync' : 'Saved') }} />}
    </section>
  )
}
