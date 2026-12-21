/** Lower case, Romanian diacritics (and any other accents) removed. */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
