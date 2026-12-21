import { useRef, useState } from 'preact/hooks'

type Tone = 'like' | 'dislike' | 'gift'
const SIGN: Record<Tone, string> = { like: '+', dislike: '−', gift: '' }

/** Likes (green), dislikes (red), gift ideas (blue), readable at a glance (20.12). Enter adds, × removes. */
export function ChipList({ title, tone, items, placeholder, onChange }: {
  title: string; tone: Tone; items: string[]; placeholder: string; onChange: (items: string[]) => void
}) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  function add(e: Event) {
    e.preventDefault()
    const v = (ref.current?.value ?? text).trim().replace(/\s+/g, ' ').slice(0, 80)
    if (!v) return
    setText('')
    if (!items.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...items, v])
  }
  return (
    <section class={`fr-sec fr-sec--${tone}`} aria-label={title}>
      <h2 class="fr-sec__title">{title}</h2>
      {items.length > 0 && (
        <ul class="fr-chips">
          {items.map((x) => (
            <li key={x} class={`fr-chip fr-chip--${tone}`}>
              {SIGN[tone] && <span aria-hidden="true">{SIGN[tone]}</span>}{x}
              <button type="button" class="fr-chip__x" aria-label={`Remove ${x} from ${title}`} onClick={() => onChange(items.filter((y) => y !== x))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <form class="fr-mini" onSubmit={add}>
        <input ref={ref} value={text} aria-label={`Add to ${title}`} placeholder={placeholder} maxLength={80}
          enterKeyHint="enter" autoComplete="off" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
      </form>
    </section>
  )
}
