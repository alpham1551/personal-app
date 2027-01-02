import type { ComponentChildren } from 'preact'
import { useEffect, useId, useState } from 'preact/hooks'
import { ARCHIVE_SECTIONS, archiveGroups, tickedLabel } from '../lists/archive'

type Props<T> = {
  items: readonly T[]
  /** ISO time the item was ticked off. */
  tickedAt: (t: T) => string
  /** Stable id: list key and the deep-link target. */
  itemKey: (t: T) => string
  /** One archived row; `label` is "ticked 3 h ago" / "ticked Thu 17 Dec 2026". */
  renderRow: (t: T, label: string) => ComponentChildren
  now: Date
  /** Deep link into an archived item: open the archive and outline that row. */
  forceOpen?: boolean
  /** How an item is put back; the default fits rows with a checkbox. */
  putBack?: string
  found?: string | null
}

/**
 * "Archive · N ▾" (20.12): the last thing on a list screen, collapsed by default, grey, so it never gets in
 * the way. Open = 3 sections by when the item was ticked (Last 24 hours, Last 7 days, Last month).
 * The only action on a row puts the item back (untick, or + in groceries), drawn by renderRow.
 */
export function Archive<T>({ items, tickedAt, itemKey, renderRow, now, forceOpen = false, found = null, putBack = 'Tick the box to put an item back.' }: Props<T>) {
  const [open, setOpen] = useState(forceOpen)
  useEffect(() => { if (forceOpen) setOpen(true) }, [forceOpen])
  const id = useId()
  const groups = archiveGroups(items, tickedAt, now)
  const n = groups.day.length + groups.week.length + groups.month.length
  return (
    <section class={`arch${open ? ' is-open' : ''}`}>
      <button type="button" class="arch__toggle" aria-expanded={open ? 'true' : 'false'} aria-controls={id}
        onClick={() => setOpen(!open)}>
        Archive · {n}<span class="arch__chev" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div class="arch__body" id={id}>
          {ARCHIVE_SECTIONS.map(({ key, title }) => (
            <div class="arch__section" key={key}>
              <h3 class="arch__h"><span>{title}</span><span>{groups[key].length}</span></h3>
              {groups[key].length ? (
                <ul class="arch__list">
                  {groups[key].map((t) => (
                    <li key={itemKey(t)} class={`arch__item${itemKey(t) === found ? ' is-found' : ''}`}>
                      {renderRow(t, tickedLabel(tickedAt(t), now))}
                    </li>
                  ))}
                </ul>
              ) : <p class="arch__empty">Nothing</p>}
            </div>
          ))}
          <p class="arch__note">{putBack} Items are deleted for good 30 days after you ticked them.</p>
        </div>
      )}
    </section>
  )
}
