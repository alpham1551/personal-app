import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { dateLabel, findDate, suggestDates, type DateGuess, type DateHit } from '../lists/typedDate'
import { Icon } from './icons'

/**
 * 27.12: a text field that reads a typed date ("call the bank tomorrow"), shared by the add bar and the edit sheet.
 * The words stay in the text on a blue mark; editing them changes the date. The caller takes them out on save.
 */
export function useDateText(text: string, setText: (v: string) => void, today: string, ref: RefObject<HTMLInputElement | null>, keptAtFirst: string[] = []) {
  /** Date words that are part of the text (×), e.g. a film title. */
  const [kept, setKept] = useState<string[]>(keptAtFirst)
  const typed = findDate(text, today, kept)
  return {
    today, text, typed, kept, setKept, ref,
    guesses: typed ? [] : suggestDates(text, today),
    onText: (v: string) => { setText(v); if (!v) setKept([]) },
    /** Tab or a tap on a guess: the word is finished in the text, where it turns blue. */
    finish: (g: DateGuess) => { setText(`${text}${g.rest} `); setKept([]); ref.current?.focus() },
    keepAsText: (h: DateHit) => { setKept([...kept, h.phrase]); ref.current?.focus() },
  }
}
type DateText = ReturnType<typeof useDateText>

/** The field; the blue mark lies behind it and scrolls with a long text. */
export function DateTextInput({ d, ...rest }: { d: DateText; 'aria-label'?: string; placeholder?: string; enterKeyHint?: 'enter'; autoComplete?: 'off' }) {
  const mark = useRef<HTMLSpanElement>(null)
  const align = () => { if (mark.current && d.ref.current) mark.current.scrollLeft = d.ref.current.scrollLeft }
  useLayoutEffect(align, [d.text])
  const { text, typed, guesses } = d
  return (
    <span class="date-text">
      <span ref={mark} class="date-text__mark" aria-hidden="true">
        {typed && <>{text.slice(0, typed.start)}<mark>{text.slice(typed.start, typed.end)}</mark>{text.slice(typed.end)}</>}
      </span>
      <input {...rest} ref={d.ref} value={text} maxLength={200} onScroll={align}
        onKeyDown={(e) => { if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && guesses[0]) { e.preventDefault(); d.finish(guesses[0]) } }}
        onInput={(e) => d.onText((e.target as HTMLInputElement).value.normalize('NFC'))} />
    </span>
  )
}

export const KeepAsText = ({ d }: { d: DateText }) => (d.typed &&
  <button type="button" class="add-date__x" aria-label="Not a date, keep it as text" onClick={() => d.keepAsText(d.typed!)}>×</button>)

export const DateGuesses = ({ d }: { d: DateText }) => (
  <>{d.guesses.map((g, i) => (
    <button key={g.iso} type="button" class="add-date__guess" onClick={() => d.finish(g)}>
      <Icon name="calendar" size={18} />{dateLabel(g.iso, d.today)}{i === 0 && <kbd>Tab</kbd>}</button>
  ))}</>
)
