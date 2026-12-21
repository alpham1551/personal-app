import { encode } from 'uqr'

/** The QR modules for a text: true = dark. Error correction M (scans through a small scratch or glare). */
export function qrMatrix(text: string): boolean[][] {
  return encode(text, { ecc: 'M', border: 0 }).data
}

/** One SVG path for all dark modules, drawn black on white with a 4-module quiet zone, crisp at any size. */
export function Qr({ text, label }: { text: string; label: string }) {
  const m = qrMatrix(text)
  const n = m.length
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${c + 4} ${r + 4}h1v1h-1z`
  return (
    <svg class="qr" viewBox={`0 0 ${n + 8} ${n + 8}`} shape-rendering="crispEdges" role="img" aria-label={label}>
      <rect width={n + 8} height={n + 8} fill="#FFFFFF" />
      <path d={d} fill="#000000" />
    </svg>
  )
}
