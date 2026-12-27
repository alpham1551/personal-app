/** Fired on window after any grocery or to-do save, so Today refreshes. */
export const LISTS_CHANGED = 'lists:changed'

export function listsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LISTS_CHANGED))
}
