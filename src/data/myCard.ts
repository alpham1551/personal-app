import { supabase } from './supabase'
import { createOutbox, isNetworkError, messageOf } from './outbox'

/** Fired on window after a card save, so an open card repaints. */
export const CARD_CHANGED = 'card:changed'
const cardChanged = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(CARD_CHANGED)) }

/** `display_name` = the name shown on the card (heading, initials, share title); null = none shown. */
export type MyCard = { display_name: string | null; title: string | null; linkedin: string | null; whatsapp: string | null; revolut: string | null }
export const EMPTY_CARD: MyCard = { display_name: null, title: null, linkedin: null, whatsapp: null, revolut: null }

const CACHE = 'cache:card'
const COLUMNS = 'display_name,title,linkedin,whatsapp,revolut'
const KEY = 'card'

async function send(row: MyCard): Promise<void> {
  // user_id defaults to auth.uid() and is the primary key: one row per user.
  const { error } = await supabase.from('my_card').upsert(row, { onConflict: 'user_id' })
  if (error) throw error
}

const outbox = createOutbox<MyCard>('outbox:card', send, isNetworkError)

const toCard = (r: any): MyCard => ({ display_name: r?.display_name ?? null, title: r?.title ?? null, linkedin: r?.linkedin ?? null, whatsapp: r?.whatsapp ?? null, revolut: r?.revolut ?? null })

function remember(c: MyCard) {
  try { localStorage.setItem(CACHE, JSON.stringify(c)) } catch { /* storage full */ }
}

/** The card saved on this device (a queued save wins). Null before the first load. */
export function peekCard(): MyCard | null {
  const queued = outbox.items()[KEY]
  if (queued) return queued
  try {
    const v = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
    return v && typeof v === 'object' ? toCard(v) : null
  } catch { return null }
}

/** The card from the server (empty card if none saved yet); the device copy when offline. */
export async function loadCard(): Promise<MyCard> {
  try {
    const { data, error } = await supabase.from('my_card').select(COLUMNS).maybeSingle()
    if (error) throw error
    const card = data ? toCard(data) : EMPTY_CARD
    remember(card)
    return outbox.items()[KEY] ?? card
  } catch (e) {
    if (!isNetworkError(e)) throw new Error(messageOf(e))
    const onDevice = peekCard()
    if (!onDevice) throw new Error('Offline, and nothing saved on this device yet')
    return onDevice
  }
}

export async function saveCard(card: MyCard): Promise<'saved' | 'queued'> {
  const queue = () => { outbox.put(KEY, card); cardChanged(); return 'queued' as const }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  try {
    await send(card)
  } catch (e) {
    if (isNetworkError(e)) return queue()
    throw new Error(messageOf(e))
  }
  outbox.remove(KEY)
  remember(card)
  cardChanged()
  return 'saved'
}

export const flushCard = (): Promise<number> => outbox.flush()
export const cardPending = (): boolean => outbox.size() > 0
