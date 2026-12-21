const GMAIL = new Set(['gmail.com', 'googlemail.com'])

/**
 * Gmail ignores dots, "+tags" and capitals, but Supabase compares emails exactly.
 * Browsers autofill the address as the user once wrote it, so normalise before logging in.
 */
export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase()
  const at = email.lastIndexOf('@')
  if (at < 1) return email
  const domain = email.slice(at + 1)
  if (!GMAIL.has(domain)) return email
  const local = email.slice(0, at).split('+')[0].replace(/\./g, '')
  return local + "@" + "gmail.com"
}
