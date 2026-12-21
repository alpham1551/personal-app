/** What a card field turns into: a link to save, nothing (field left empty) or a reason it was not accepted. */
export type Checked = { url: string | null } | { error: string }

const withScheme = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`)

/** "linkedin.com/in/name", "www.linkedin.com/in/name/" or a full link → https link. */
export function linkedinUrl(input: string): Checked {
  const s = input.trim()
  if (!s) return { url: null }
  let u: URL
  try { u = new URL(withScheme(s)) } catch { return { error: 'LinkedIn: not a link' } }
  if (!/(^|\.)linkedin\.com$/i.test(u.hostname) || u.pathname.length < 2) return { error: 'LinkedIn: use your profile link, e.g. linkedin.com/in/your-name' }
  return { url: `https://${u.hostname.toLowerCase()}${u.pathname}` }
}

/**
 * A wa.me link (share tags like ?s=t dropped) or a phone number in any spacing. "+40 7…", "0040 7…"
 * and a Romanian "07…" (10 digits) all become wa.me/407….
 */
export function whatsappUrl(input: string): Checked {
  const s = input.trim()
  if (!s) return { url: null }
  let digits: string
  const link = s.match(/^(?:https?:\/\/)?(?:api\.)?wa\.me\/(\+?[\d]+)/i)
  if (link) digits = link[1].replace(/\D/g, '')
  else if (/^[\d\s+().-]+$/.test(s)) {
    digits = s.replace(/\D/g, '')
    if (digits.startsWith('00')) digits = digits.slice(2)
    else if (!s.startsWith('+') && /^0\d{9}$/.test(digits)) digits = `40${digits.slice(1)}`
  } else return { error: 'WhatsApp: a number or a wa.me link' }
  if (digits.length < 8 || digits.length > 15) return { error: 'WhatsApp: the number needs its country code, e.g. +40 7…' }
  return { url: `https://wa.me/${digits}` }
}

/** "@handle", "handle" or "revolut.me/handle" → https://revolut.me/handle. */
export function revolutUrl(input: string): Checked {
  const s = input.trim()
  if (!s) return { url: null }
  const m = s.match(/^(?:(?:https?:\/\/)?(?:www\.)?revolut\.me\/)?@?([a-z0-9._-]{3,30})\/?$/i)
  if (!m) return { error: 'Revolut: your @handle or revolut.me link' }
  return { url: `https://revolut.me/${m[1].toLowerCase()}` }
}

/** The link as shown under the QR: no https://, no www., no closing slash. */
export const shortLink = (url: string) => url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
