import { addDays, longDay } from './todos'

// 27.12: a date typed in the add bar ("call the bank tomorrow", "24 dec", "24.12", "mâine") becomes the due date.
// Dates are Bucharest yyyy-mm-dd strings; `today` is passed in.

/** A date found in the text: where its words are (with a leading "on", "by", "pe"…) and what they say. */
export type DateHit = { iso: string; start: number; end: number; phrase: string }

const MONTH_WORDS = [
  ['january', 'ianuarie'], ['february', 'februarie'], ['march', 'martie'], ['april', 'aprilie'], ['may', 'mai'], ['june', 'iunie'],
  ['july', 'iulie'], ['august'], ['september', 'septembrie'], ['october', 'octombrie'], ['november', 'noiembrie'], ['december', 'decembrie'],
]
/** Finished while typing: the word → days from today. */
const DAY_WORDS: Record<string, number> = { today: 0, tomorrow: 1, azi: 0, astazi: 0, maine: 1, poimaine: 2 }

const BEFORE = '(?<=^|[\\s(,;])'
const AFTER = '(?=$|[\\s),;!?]|[.:](?:\\s|$))'
const ORDINAL = '(?:st|nd|rd|th)?'
const YEAR = '(?:,?\\s+(20\\d\\d))?'
const rx = (body: string) => new RegExp(BEFORE + body + AFTER, 'g')
const RELATIVE = rx('(?:(?:the\\s+)?(day\\s+after\\s+tomorrow)|(today|tomorrow|tmrw|tmr|azi|astazi|maine|poimaine))')
const ISO = rx('(20\\d\\d)-(\\d\\d?)-(\\d\\d?)')
/** 24.12, 24/12/2027. The month needs two digits, so "1.5 l" and "24/7" are not dates. */
const NUMBERS = rx('(\\d{1,2})([./])(\\d\\d)(?:\\2(20\\d\\d|\\d\\d))?')
const DAY_MONTH = rx(`(?:the\\s+)?(\\d{1,2})${ORDINAL}\\s*(?:of\\s+)?([a-z]{3,})\\.?${YEAR}`)
const MONTH_DAY = rx(`([a-z]{3,})\\.?\\s+(\\d{1,2})${ORDINAL}${YEAR}`)
const LINK_WORD = /(?:^|\s)((?:on|by|for|due|until|till|pe|pana|pentru)\s+)$/

/** Lower case without diacritics, same length, so positions match the text. */
const FOLD: Record<string, string> = { ă: 'a', â: 'a', î: 'i', ș: 's', ş: 's', ț: 't', ţ: 't' }
const fold = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase()).replace(/[ăâîșşțţĂÂÎȘŞȚŢ]/g, (c) => FOLD[c.toLowerCase()])

/** 1-12 for a month name or its first 3+ letters, English or Romanian; 0 = not a month ("noi" is "we"). */
const monthOf = (w: string) => (w.length < 3 || w === 'noi' ? 0 : MONTH_WORDS.findIndex((names) => names.some((n) => n.startsWith(w))) + 1)

const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return m >= 1 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null
}
/** With no year: the next time that day comes, today included (29 Feb waits for a leap year). */
function dated(day: number, month: number, year: string | undefined, today: string): string | null {
  if (year) return iso(Number(year) + (year.length === 2 ? 2000 : 0), month, day)
  const y = Number(today.slice(0, 4))
  for (let i = 0; i <= 8; i++) {
    const d = iso(y + i, month, day)
    if (d && d >= today) return d
  }
  return null
}

function hit(folded: string, start: number, end: number, day: string): DateHit {
  for (let m; (m = LINK_WORD.exec(folded.slice(0, start)));) start -= m[1].length
  return { iso: day, start, end, phrase: folded.slice(start, end) }
}

/** The last date in the text, or null. `ignored` = phrases the user said are part of the text. */
export function findDate(text: string, today: string, ignored: string[] = []): DateHit | null {
  const f = fold(text)
  const found: DateHit[] = []
  const scan = (re: RegExp, day: (m: RegExpMatchArray) => string | null) => {
    for (const m of f.matchAll(re)) {
      const d = day(m)
      if (d) found.push(hit(f, m.index!, m.index! + m[0].length, d))
    }
  }
  scan(RELATIVE, (m) => addDays(today, m[1] ? 2 : DAY_WORDS[m[2]] ?? 1))
  scan(ISO, (m) => iso(+m[1], +m[2], +m[3]))
  scan(NUMBERS, (m) => dated(+m[1], +m[3], m[4], today))
  scan(DAY_MONTH, (m) => {
    // Romanian "2 mai mari" = 2 bigger ones: "mai" is May only at the end or before a year.
    if (m[2] === 'mai' && !m[3] && f.slice(m.index! + m[0].length).trim()) return null
    return dated(+m[1], monthOf(m[2]), m[3], today)
  })
  scan(MONTH_DAY, (m) => (m[1] === 'mai' ? null : dated(+m[2], monthOf(m[1]), m[3], today)))
  // Where two readings overlap, the one that starts first (then the longer) is meant.
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const apart = found.filter((h, i) => !found.slice(0, i).some((o) => o.end > h.start))
  return apart.filter((h) => !ignored.includes(h.phrase)).pop() ?? null
}

/** Every date phrase in the text: the ones a saved title already has are text, not a new date. */
export function datePhrases(text: string, today: string): string[] {
  const out: string[] = []
  for (let h; (h = findDate(text, today, out));) out.push(h.phrase)
  return out
}

/** A half-typed date and the letters that finish it. */
export type DateGuess = { iso: string; rest: string }

/** What a half-typed last word could become: "tom" → tomorrow, "24 de" → 24 december. At most 2. Finished words are findDate's. */
export function suggestDates(text: string, today: string): DateGuess[] {
  const f = fold(text)
  const md = new RegExp(`${BEFORE}(\\d{1,2})${ORDINAL}\\s*([a-z]{2,})$`).exec(f)
  if (md) {
    if (monthOf(md[2])) return []
    return MONTH_WORDS.flatMap((names, i) => {
      const name = names.find((n) => n.startsWith(md[2]))
      const d = name ? dated(+md[1], i + 1, undefined, today) : null
      return name && d ? [{ iso: d, rest: name.slice(md[2].length) }] : []
    }).slice(0, 2)
  }
  const w = new RegExp(`${BEFORE}([a-z]{3,})$`).exec(f)?.[1]
  // "mai" (more, May) is too common a word to answer with "mâine".
  const word = w && w !== 'mai' ? Object.keys(DAY_WORDS).find((k) => k !== w && k.startsWith(w)) : undefined
  return w && word ? [{ iso: addDays(today, DAY_WORDS[word]), rest: word.slice(w.length) }] : []
}

/** The text without the date's words, tidied. */
export function withoutDate(text: string, h: DateHit): string {
  return `${text.slice(0, h.start)} ${text.slice(h.end)}`
    .replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,;.:!?)])/g, '$1').replace(/^[\s,;.:]+|[\s,;:]+$/g, '')
}

/** "Tomorrow · Mon 28 Dec 2026" */
export function dateLabel(day: string, today: string): string {
  const near = day === today ? 'Today · ' : day === addDays(today, 1) ? 'Tomorrow · ' : ''
  return near + longDay(day)
}
