/** Display helpers for measurement values (1 decimal at most). */
export const round1 = (v: number) => Math.round(v * 10) / 10

export function fmtValue(key: string, v: number | null): string {
  if (v == null) return ''
  if (key === 'weight_kg' || key === 'body_fat') return round1(v).toFixed(1)
  return String(round1(v))
}

export function fmtDelta(d: number): string {
  const r = round1(d)
  if (r === 0) return '0'
  return (r > 0 ? '+' : '−') + String(Math.abs(r))
}

/** yyyy-mm-dd → dd.mm.yyyy (or dd.mm when short). */
export function fmtDate(iso: string, short = false): string {
  const [y, m, d] = iso.split('-')
  return short ? `${d}.${m}` : `${d}.${m}.${y}`
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** yyyy-mm-dd → "23 Nov", with the year when it is not today's year. */
export function shortDay(iso: string, today: string): string {
  const [y, m, d] = iso.split('-')
  return `${Number(d)} ${MON[Number(m) - 1]}${y === today.slice(0, 4) ? '' : ` ${y}`}`
}
