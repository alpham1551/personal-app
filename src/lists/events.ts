/** Fired on window after any grocery or to-do save, so badges and Today refresh. */
export const LISTS_CHANGED = 'lists:changed'

export function listsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LISTS_CHANGED))
}
