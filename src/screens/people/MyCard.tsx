import { useEffect, useRef, useState } from 'preact/hooks'
import { CARD_CHANGED, loadCard, peekCard, type MyCard as Card } from '../../data/myCard'
import { useSaved } from '../../data/useSaved'
import { Qr } from '../../card/Qr'
import { shortLink } from '../../card/links'
import type { IconName } from '../../ui/icons'
import { Tabs } from '../../ui/Tabs'
import { CardSheet } from './CardSheet'
import { useScreenOn } from './useScreenOn'
import { PrivateInfo } from './PrivateInfo'
import { Goals } from './Goals'
import { Values } from './Values'
import { initials } from '../../friends/friends'
import './people.css'

type Kind = 'linkedin' | 'whatsapp' | 'revolut'
const KINDS: { id: Kind; label: string; icon: IconName }[] = [
  { id: 'linkedin', label: 'LinkedIn', icon: 'linkedin' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp' },
  { id: 'revolut', label: 'Revolut', icon: 'revolut' },
]

/** Initials for the card mark: first letters of the first two words; titles after a comma are ignored. */
export const cardInitials = (name: string): string => initials({ name: name.split(',')[0]!.trim() || name })

/** My card tab: the card someone scans (LinkedIn first), then goals, values and private lines, each behind a switch. */
export function MyCard({ params = {} }: { params?: Record<string, string> }) {
  const { data, error } = useSaved<Card>(peekCard, loadCard, 'card', [CARD_CHANGED])
  const [kind, setKind] = useState<Kind>('linkedin')
  const [editing, setEditing] = useState(params.edit === '1')
  const [toast, setToast] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useScreenOn()

  useEffect(() => () => window.clearTimeout(timer.current), [])
  const say = (msg: string) => {
    setToast(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 2000)
  }

  const link = data?.[kind] ?? null
  const name = data?.display_name?.trim() || null
  const label = KINDS.find((k) => k.id === kind)!.label
  const empty = data !== null && !data.linkedin && !data.whatsapp && !data.revolut

  async function copy() {
    if (!link) return
    try { await navigator.clipboard.writeText(link); say('Copied') } catch (e) { say(`Copy failed: ${e instanceof Error ? e.message : String(e)}`) }
  }
  async function share() {
    if (!link) return
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: name ?? 'My card', url: link }) } catch (e) {
        if ((e as { name?: string })?.name !== 'AbortError') say(`Share failed: ${e instanceof Error ? e.message : String(e)}`)
      }
      return
    }
    await copy()
  }

  return (
    <main class="screen card">
      <h1 class="screen__title">My card<span class="screen__cursor">_</span></h1>
      {error && <p class="alert" role="alert">{error}</p>}

      {(name || data?.title || data?.photo) && (
        <div class="card-me">
          {data?.photo
            ? <img class="card-me__mark" src={data.photo} alt="" width={56} height={56} />
            : name && <div class="card-me__mark" aria-hidden="true">{cardInitials(name)}</div>}
          <div class="card-me__text">
            {name && <strong>{name}</strong>}
            {data?.title && <span>{data.title}</span>}
          </div>
        </div>
      )}

      {data === null && !error && <p class="card-note">Loading…</p>}
      {empty && <p class="card-note">Add your links</p>}

      {data !== null && !empty && (
        <>
          <Tabs items={KINDS} current={kind} onChange={(id) => setKind(id as Kind)} />
          <div id={`panel-${kind}`} role="tabpanel" aria-labelledby={`tab-${kind}`} class="card-panel">
            {link ? (
              <>
                <div class="card-qr"><Qr text={link} label={`QR code for ${label}: ${shortLink(link)}`} /></div>
                <p class="card-link">{shortLink(link)}</p>
                <div class="card-actions">
                  <button type="button" class="btn-primary" onClick={share}>Share</button>
                  <button type="button" class="btn-secondary" onClick={copy}>Copy link</button>
                </div>
              </>
            ) : (
              <p class="card-note">No {label} link yet</p>
            )}
          </div>
        </>
      )}

      <Goals say={say} />
      <Values say={say} />
      <PrivateInfo say={say} />

      <button type="button" class="card-edit" onClick={() => setEditing(true)}>Card details ›</button>
      {editing && data !== null && (
        <CardSheet card={data} onClose={() => setEditing(false)}
          onSaved={(how) => { setEditing(false); say(how === 'queued' ? 'Saved on this phone · will sync' : 'Card saved') }} />
      )}
      {toast && <p class="card-toast" role="status">{toast}</p>}
    </main>
  )
}
